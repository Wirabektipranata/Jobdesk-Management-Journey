BEGIN;

ALTER TABLE public.daily_task_entries
  ADD COLUMN IF NOT EXISTS result_link text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS result_files jsonb NOT NULL DEFAULT '[]'::jsonb;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('journeyfx-daily-task-files', 'journeyfx-daily-task-files', false, 20971520,
        ARRAY['application/pdf','video/mp4','video/webm','video/quicktime'])
ON CONFLICT (id) DO UPDATE SET
  public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS daily_task_file_read ON storage.objects;
CREATE POLICY daily_task_file_read ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'journeyfx-daily-task-files'
  AND (
    EXISTS (
      SELECT 1 FROM public.daily_task_entries AS entry
      WHERE entry.result_files @> jsonb_build_array(jsonb_build_object('path', name))
    )
    OR ((storage.foldername(name))[1] = (SELECT auth.uid())::text
        AND (SELECT journeyfx_private.workspace_role()) IS NOT NULL)
  )
);

DROP POLICY IF EXISTS daily_task_file_insert ON storage.objects;
CREATE POLICY daily_task_file_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'journeyfx-daily-task-files'
  AND cardinality(storage.foldername(name)) = 2
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  AND (storage.foldername(name))[2] = (clock_timestamp() AT TIME ZONE 'Asia/Jakarta')::date::text
  AND storage.filename(name) ~ '^[0-9a-f-]{36}\.(pdf|mp4|webm|mov)$'
  AND (SELECT journeyfx_private.workspace_role()) IS NOT NULL
  AND EXISTS (SELECT 1 FROM public.team_members AS member
              WHERE member.user_id = (SELECT auth.uid()) AND member.is_active)
);

DROP POLICY IF EXISTS daily_task_file_cleanup ON storage.objects;
CREATE POLICY daily_task_file_cleanup ON storage.objects FOR DELETE TO authenticated USING (
  bucket_id = 'journeyfx-daily-task-files'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  AND (SELECT journeyfx_private.workspace_role()) IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.daily_task_entries AS entry
    WHERE entry.result_files @> jsonb_build_array(jsonb_build_object('path', name))
  )
);

CREATE OR REPLACE FUNCTION public.save_daily_task_result(
  p_pic_id text,
  p_work_date date,
  p_activity text,
  p_status text,
  p_note text,
  p_expected_updated_at timestamptz,
  p_link text,
  p_file_path text,
  p_file_name text
)
RETURNS public.daily_task_entries
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  saved public.daily_task_entries;
  prior public.daily_task_entries;
  files jsonb;
  link text;
  uploader uuid := auth.uid();
BEGIN
  IF (SELECT journeyfx_private.workspace_role()) IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.team_members AS member
    WHERE member.id = p_pic_id AND member.is_active AND member.user_id = uploader
  ) THEN
    RAISE EXCEPTION 'Tugas ini hanya bisa diubah oleh PIC yang ditugaskan.' USING ERRCODE = '42501';
  END IF;

  IF p_work_date IS NULL OR p_work_date <> (clock_timestamp() AT TIME ZONE 'Asia/Jakarta')::date THEN
    RAISE EXCEPTION 'Checklist tanggal ini sudah ditutup. Buka checklist hari ini.' USING ERRCODE = '22023';
  END IF;
  -- Serialize the day boundary against report finalization, including in-flight saves.
  PERFORM pg_advisory_xact_lock_shared(20261206, p_work_date - DATE '2000-01-01');
  IF p_work_date <> (clock_timestamp() AT TIME ZONE 'Asia/Jakarta')::date THEN
    RAISE EXCEPTION 'Checklist tanggal ini sudah ditutup. Buka checklist hari ini.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO prior FROM public.daily_task_entries AS entry
  WHERE entry.work_date = p_work_date AND entry.pic_id = p_pic_id AND entry.activity = p_activity;

  IF prior.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION 'Tugas sudah berubah. Muat ulang daftar.';
  END IF;

  link := btrim(coalesce(p_link, prior.result_link, ''));
  IF char_length(link) > 2048 OR (link <> '' AND
      link !~* '^https?://[^/?#@[:space:]]+([/?#][^[:space:]]*)?$') THEN
    RAISE EXCEPTION 'Masukkan link HTTP atau HTTPS yang valid.' USING ERRCODE = '22023';
  END IF;

  files := coalesce(prior.result_files, '[]'::jsonb);
  IF p_file_path IS NOT NULL THEN
    IF jsonb_array_length(files) >= 5 OR coalesce(char_length(btrim(p_file_name)),0) NOT BETWEEN 1 AND 250
      OR cardinality(string_to_array(p_file_path, '/')) <> 3
      OR split_part(p_file_path, '/', 1) <> uploader::text
      OR split_part(p_file_path, '/', 2) <> p_work_date::text
      OR split_part(p_file_path, '/', 3) !~ '^[0-9a-f-]{36}\.(pdf|mp4|webm|mov)$'
      OR NOT EXISTS (
        SELECT 1 FROM storage.objects AS object
        WHERE object.bucket_id = 'journeyfx-daily-task-files' AND object.name = p_file_path
        FOR KEY SHARE
      ) THEN
      RAISE EXCEPTION 'Lampiran belum tersedia atau batas lima file telah tercapai.' USING ERRCODE = '22023';
    END IF;
    files := files || jsonb_build_array(jsonb_build_object('path', p_file_path, 'name', btrim(p_file_name)));
  END IF;
  IF p_status = 'completed' AND link = '' AND files = '[]'::jsonb
     AND prior.status IS DISTINCT FROM 'completed' THEN
    RAISE EXCEPTION 'Tambahkan PDF, video, atau link sebelum menandai tugas selesai.' USING ERRCODE = '22023';
  END IF;
  IF p_status = 'completed' AND link = '' AND files = '[]'::jsonb AND prior.result_link <> '' THEN
    RAISE EXCEPTION 'Tugas selesai harus memiliki bukti hasil.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.daily_task_entries AS entry
    (pic_id, work_date, activity, scheduled_for, expected_output, status, note, result_link, result_files)
  SELECT member.id, p_work_date, item.value->>'activity', item.value->>'time',
         item.value->>'output', p_status, btrim(coalesce(p_note, '')), link, files
  FROM public.team_members AS member
  CROSS JOIN LATERAL jsonb_array_elements(member.daily_jobdesk->'checklist') AS item(value)
  WHERE member.id = p_pic_id AND member.is_active AND member.user_id = uploader
    AND item.value->>'activity' = p_activity
  LIMIT 1
  ON CONFLICT (work_date, pic_id, activity) DO UPDATE
  SET status = EXCLUDED.status, note = EXCLUDED.note, updated_at = clock_timestamp(),
      result_link = EXCLUDED.result_link, result_files = EXCLUDED.result_files
  WHERE entry.updated_at = p_expected_updated_at
  RETURNING entry.* INTO saved;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tugas sudah berubah atau tidak tersedia. Muat ulang daftar.';
  END IF;
  RETURN saved;
END;
$$;

-- Older clients still pass the same arguments, but also use the new cutoff.
CREATE OR REPLACE FUNCTION public.save_daily_task(
  p_pic_id text, p_work_date date, p_activity text, p_status text, p_note text, p_expected_updated_at timestamptz
)
RETURNS public.daily_task_entries
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT * FROM public.save_daily_task_result(
    p_pic_id, p_work_date, p_activity, p_status, p_note, p_expected_updated_at, NULL, NULL, NULL
  );
$$;

REVOKE ALL ON FUNCTION public.save_daily_task_result(text,date,text,text,text,timestamptz,text,text,text)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_daily_task_result(text,date,text,text,text,timestamptz,text,text,text)
TO authenticated;

CREATE TABLE IF NOT EXISTS public.daily_task_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_date date NOT NULL,
  pic_id text NOT NULL REFERENCES public.team_members(id) ON DELETE RESTRICT,
  scheduled integer NOT NULL,
  completed integer NOT NULL,
  blocked integer NOT NULL,
  score integer GENERATED ALWAYS AS (round(completed * 100.0 / nullif(scheduled, 0))::integer) STORED,
  finalized_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (work_date, pic_id)
);
ALTER TABLE public.daily_task_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.daily_task_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.daily_task_reports TO authenticated;

DROP POLICY IF EXISTS daily_task_reports_read ON public.daily_task_reports;
CREATE POLICY daily_task_reports_read ON public.daily_task_reports FOR SELECT TO authenticated USING (
  (SELECT journeyfx_private.is_manager())
  OR (
    (SELECT journeyfx_private.workspace_role()) IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.team_members AS member
      WHERE member.id = daily_task_reports.pic_id AND member.is_active AND member.user_id = (SELECT auth.uid())
    )
  )
);

CREATE TABLE IF NOT EXISTS journeyfx_private.daily_task_report_state (
  singleton boolean PRIMARY KEY CHECK (singleton),
  next_date date NOT NULL
);
REVOKE ALL ON journeyfx_private.daily_task_report_state FROM PUBLIC, anon, authenticated;
INSERT INTO journeyfx_private.daily_task_report_state (singleton, next_date)
VALUES (true, (clock_timestamp() AT TIME ZONE 'Asia/Jakarta')::date)
ON CONFLICT (singleton) DO NOTHING;

CREATE OR REPLACE FUNCTION journeyfx_private.finalize_daily_task_reports()
RETURNS void
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  report_date date;
  today date := (clock_timestamp() AT TIME ZONE 'Asia/Jakarta')::date;
BEGIN
  SELECT next_date INTO report_date FROM journeyfx_private.daily_task_report_state
  WHERE singleton FOR UPDATE;

  WHILE report_date < today LOOP
    PERFORM pg_advisory_xact_lock(20261206, report_date - DATE '2000-01-01');
    INSERT INTO public.daily_task_entries (work_date, pic_id, activity, scheduled_for, expected_output, status)
    SELECT report_date, member.id, item.value->>'activity', item.value->>'time', item.value->>'output', 'pending'
    FROM public.team_members AS member
    CROSS JOIN LATERAL jsonb_array_elements(member.daily_jobdesk->'checklist') AS item(value)
    WHERE member.is_active
    ON CONFLICT (work_date, pic_id, activity) DO NOTHING;

    INSERT INTO public.daily_task_reports (work_date, pic_id, scheduled, completed, blocked)
    SELECT report_date, entry.pic_id,
      count(*) FILTER (WHERE status <> 'skipped' AND (
        status <> 'pending' OR scheduled_for !~* '^(mingguan|sesuai\y|jika\y|sebelum rilis|sebelum live|sesi live|setelah sesi)'
      ))::integer,
      count(*) FILTER (WHERE status = 'completed')::integer,
      count(*) FILTER (WHERE status = 'blocked')::integer
    FROM public.daily_task_entries AS entry
    WHERE entry.work_date = report_date
    GROUP BY entry.pic_id
    ON CONFLICT (work_date, pic_id) DO NOTHING;
    report_date := report_date + 1;
  END LOOP;

  UPDATE journeyfx_private.daily_task_report_state SET next_date = report_date WHERE singleton;
END;
$$;
REVOKE ALL ON FUNCTION journeyfx_private.finalize_daily_task_reports() FROM PUBLIC, anon, authenticated;

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
SELECT cron.schedule('journeyfx-close-daily-tasks', '*/5 * * * *',
                     'SELECT journeyfx_private.finalize_daily_task_reports();');

NOTIFY pgrst, 'reload schema';
COMMIT;

BEGIN;

ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS daily_jobdesk jsonb;

CREATE TABLE IF NOT EXISTS public.daily_task_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pic_id text NOT NULL REFERENCES public.team_members(id) ON DELETE RESTRICT,
  work_date date NOT NULL,
  activity text NOT NULL CHECK (octet_length(activity) BETWEEN 1 AND 1000),
  scheduled_for text NOT NULL,
  expected_output text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'in_progress', 'completed', 'blocked', 'skipped')),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 1000),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (work_date, pic_id, activity)
);

ALTER TABLE public.daily_task_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.daily_task_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.daily_task_entries TO authenticated;

DROP POLICY IF EXISTS daily_tasks_read ON public.daily_task_entries;
CREATE POLICY daily_tasks_read ON public.daily_task_entries FOR SELECT TO authenticated
USING (
  (SELECT journeyfx_private.is_manager())
  OR (
    (SELECT journeyfx_private.workspace_role()) IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.team_members AS member
      WHERE member.id = daily_task_entries.pic_id
        AND member.is_active
        AND member.user_id = (SELECT auth.uid())
    )
  )
);

-- Save only the caller's own checklist items and copy wording from the authorized
-- guide. The unique key makes each activity appear once per PIC per WIB date.
CREATE OR REPLACE FUNCTION public.save_daily_task(
  p_pic_id text,
  p_work_date date,
  p_activity text,
  p_status text,
  p_note text,
  p_expected_updated_at timestamptz
)
RETURNS public.daily_task_entries
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  saved public.daily_task_entries;
BEGIN
  IF (SELECT journeyfx_private.workspace_role()) IS NULL THEN
    RAISE EXCEPTION 'Akun tidak aktif atau tidak berwenang.' USING ERRCODE = '42501';
  END IF;

  IF p_work_date IS NULL OR p_work_date > (now() AT TIME ZONE 'Asia/Jakarta')::date THEN
    RAISE EXCEPTION 'Tanggal harus hari ini atau sebelumnya (WIB).' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.daily_task_entries AS entry
    (pic_id, work_date, activity, scheduled_for, expected_output, status, note)
  SELECT member.id, p_work_date, item.value->>'activity', item.value->>'time',
         item.value->>'output', p_status, btrim(coalesce(p_note, ''))
  FROM public.team_members AS member
  CROSS JOIN LATERAL jsonb_array_elements(member.daily_jobdesk->'checklist') AS item(value)
  WHERE member.id = p_pic_id
    AND member.is_active
    AND member.user_id = (SELECT auth.uid())
    AND item.value->>'activity' = p_activity
  LIMIT 1
  ON CONFLICT (work_date, pic_id, activity) DO UPDATE
  SET status = EXCLUDED.status, note = EXCLUDED.note, updated_at = clock_timestamp()
  WHERE entry.updated_at = p_expected_updated_at
  RETURNING entry.* INTO saved;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tugas sudah berubah atau tidak tersedia untuk akun Anda. Muat ulang daftar.'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN saved;
END;
$$;

REVOKE ALL ON FUNCTION public.save_daily_task(text, date, text, text, text, timestamptz)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_daily_task(text, date, text, text, text, timestamptz)
TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

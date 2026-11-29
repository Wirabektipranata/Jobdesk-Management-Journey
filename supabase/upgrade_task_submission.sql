-- JourneyFX V2.3 task brief and deliverables add-on. Run once in SQL Editor / Database.
-- Backup first; no existing data is deleted. Depends on V2.2 RLS helpers.
BEGIN;
ALTER TABLE public.tasks ADD COLUMN description text NOT NULL DEFAULT '' CHECK (char_length(description)<=10000), ADD COLUMN expected_output text NOT NULL DEFAULT '' CHECK (char_length(expected_output)<=3000);
CREATE TABLE public.task_deliverables (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 task_id text NOT NULL REFERENCES public.tasks(id) ON DELETE RESTRICT,
 author_id uuid NOT NULL DEFAULT auth.uid(),
 kind text NOT NULL CHECK (kind IN ('instruction','submission')),
 description text NOT NULL DEFAULT '' CHECK (char_length(description)<=10000),
 links text[] NOT NULL DEFAULT '{}',
 files jsonb NOT NULL DEFAULT '[]',
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 CHECK (cardinality(links)<=10),
 CHECK (jsonb_typeof(files)='array'),
 CHECK (length(btrim(description))>0 OR cardinality(links)>0 OR files<>'[]'::jsonb)
);
CREATE INDEX task_deliverables_task_idx ON public.task_deliverables(task_id,created_at);
ALTER TABLE public.task_deliverables ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.task_deliverables FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.task_deliverables TO authenticated;
GRANT INSERT(id,task_id,kind,description,links,files) ON public.task_deliverables TO authenticated;
CREATE POLICY jfx_deliverables_read ON public.task_deliverables FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id=task_id));
CREATE POLICY jfx_deliverables_insert ON public.task_deliverables FOR INSERT TO authenticated WITH CHECK (
 author_id=(SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.tasks t WHERE t.id=task_id AND t.status IN ('Pending','In Progress','In Review') AND (
 (kind='instruction' AND (SELECT journeyfx_private.is_manager())) OR
 (kind='submission' AND t.pic_id=(SELECT journeyfx_private.current_pic_id()) AND t.status IN ('Pending','In Progress'))))
);
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES (
 'journeyfx-task-files','journeyfx-task-files',false,20971520,
 ARRAY['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.presentationml.presentation','image/png','image/jpeg','image/webp','video/mp4','application/zip','text/plain','text/csv']
);
-- Objects: task id / uploader uid / deliverable uuid / random file basename.
CREATE POLICY jfx_task_file_read ON storage.objects FOR SELECT TO authenticated USING (
 bucket_id='journeyfx-task-files' AND EXISTS(SELECT 1 FROM public.tasks t WHERE t.id=(storage.foldername(name))[1])
);
CREATE POLICY jfx_task_file_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (
 bucket_id='journeyfx-task-files' AND cardinality(storage.foldername(name))=3 AND (storage.foldername(name))[2]=(SELECT auth.uid())::text
 AND (storage.foldername(name))[3] ~ '^[0-9a-f-]{36}$'
 AND EXISTS(SELECT 1 FROM public.tasks t WHERE t.id=(storage.foldername(name))[1] AND ((t.status IN ('Pending','In Progress','In Review') AND (SELECT journeyfx_private.is_manager())) OR (t.status IN ('Pending','In Progress') AND t.pic_id=(SELECT journeyfx_private.current_pic_id()))))
);
-- Cleanup of failed uploads only; submitted files cannot be overwritten/deleted by a client.
CREATE POLICY jfx_task_file_cleanup ON storage.objects FOR DELETE TO authenticated USING (
 bucket_id='journeyfx-task-files' AND (storage.foldername(name))[2]=(SELECT auth.uid())::text
 AND EXISTS(SELECT 1 FROM public.tasks t WHERE t.id=(storage.foldername(name))[1])
 AND NOT EXISTS(SELECT 1 FROM public.task_deliverables d WHERE d.task_id=(storage.foldername(name))[1] AND d.id::text=(storage.foldername(name))[3])
);
-- Invoker: existing task RLS and guard stay in effect. Lock task to serialize submissions.
CREATE FUNCTION journeyfx_private.guard_deliverable() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE t public.tasks%ROWTYPE; f jsonb; l text; file_path text; prefix text;
BEGIN
 IF auth.uid() IS NULL OR NEW.author_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Invalid author'; END IF;
 SELECT * INTO t FROM public.tasks WHERE id=NEW.task_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Task unavailable'; END IF;
 IF NEW.kind='submission' THEN
   IF t.pic_id IS DISTINCT FROM journeyfx_private.current_pic_id() OR journeyfx_private.current_pic_id() IS NULL OR t.status NOT IN ('Pending','In Progress') THEN RAISE EXCEPTION 'Only the assigned PIC can submit an open task'; END IF;
 ELSIF NEW.kind='instruction' THEN
   IF NOT journeyfx_private.is_manager() OR t.status NOT IN ('Pending','In Progress','In Review') THEN RAISE EXCEPTION 'Only management can attach instructions to an open task'; END IF;
 ELSE RAISE EXCEPTION 'Invalid kind'; END IF;
 IF jsonb_typeof(NEW.files) IS DISTINCT FROM 'array' OR jsonb_array_length(NEW.files)>5 THEN RAISE EXCEPTION 'Maximum 5 files'; END IF;
 IF cardinality(NEW.links)>10 THEN RAISE EXCEPTION 'Maximum 10 links'; END IF;
 FOREACH l IN ARRAY NEW.links LOOP
   IF l IS NULL OR length(l)>2048 OR l !~* '^https?://[^[:space:]]+$' THEN RAISE EXCEPTION 'Invalid HTTP(S) link'; END IF;
 END LOOP;
 prefix := NEW.task_id||'/'||NEW.author_id::text||'/'||NEW.id::text||'/';
 FOR f IN SELECT value FROM jsonb_array_elements(NEW.files) LOOP
   file_path:=f->>'path';
   IF jsonb_typeof(f) IS DISTINCT FROM 'object' OR coalesce(length(f->>'name'),0) NOT BETWEEN 1 AND 250 OR file_path IS NULL OR left(file_path,length(prefix))<>prefix OR substring(file_path from length(prefix)+1) !~ '^[A-Za-z0-9._-]{1,200}$' OR NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='journeyfx-task-files' AND o.name=file_path) THEN RAISE EXCEPTION 'Invalid or missing attachment'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER jfx_deliverables_guard BEFORE INSERT ON public.task_deliverables FOR EACH ROW EXECUTE FUNCTION journeyfx_private.guard_deliverable();
CREATE FUNCTION journeyfx_private.submit_deliverable() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF NEW.kind='submission' THEN
   UPDATE public.tasks SET status='In Review',progress=99 WHERE id=NEW.task_id AND status IN ('Pending','In Progress');
   IF NOT FOUND THEN RAISE EXCEPTION 'Task changed; reload before submitting'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER jfx_deliverables_submit AFTER INSERT ON public.task_deliverables FOR EACH ROW EXECUTE FUNCTION journeyfx_private.submit_deliverable();
-- Prevent the legacy status-only PIC submission path. Management can reopen for revision.
CREATE FUNCTION journeyfx_private.require_submission_evidence() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF journeyfx_private.workspace_role()='pic' THEN
   IF OLD.status='In Review' THEN RAISE EXCEPTION 'Management must return this task for revision first' USING ERRCODE='42501'; END IF;
   IF NEW.status='In Review' AND (pg_trigger_depth()<2 OR NOT EXISTS (
     SELECT 1 FROM public.task_deliverables d WHERE d.task_id=OLD.id AND d.kind='submission' AND d.author_id=auth.uid() AND d.created_at=statement_timestamp()
   )) THEN RAISE EXCEPTION 'Submit work result with description, file or link' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER tasks_evidence_before_update BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION journeyfx_private.require_submission_evidence();
REVOKE ALL ON FUNCTION journeyfx_private.guard_deliverable(),journeyfx_private.submit_deliverable(),journeyfx_private.require_submission_evidence() FROM PUBLIC, anon, authenticated;
COMMIT;

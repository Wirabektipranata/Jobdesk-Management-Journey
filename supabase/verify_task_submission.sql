-- Read-only structural checks; run after upgrade, in Database mode.
SELECT table_name,column_name,data_type FROM information_schema.columns WHERE table_schema='public' AND (table_name='task_deliverables' OR (table_name='tasks' AND column_name IN ('description','expected_output'))) ORDER BY table_name,ordinal_position;
SELECT id,public,file_size_limit,allowed_mime_types FROM storage.buckets WHERE id='journeyfx-task-files';
SELECT schemaname,tablename,policyname,cmd FROM pg_policies WHERE policyname LIKE 'jfx_%' ORDER BY schemaname,tablename,policyname;
SELECT event_object_table,trigger_name,action_timing,event_manipulation FROM information_schema.triggers WHERE trigger_name IN ('jfx_deliverables_guard','jfx_deliverables_submit','tasks_evidence_before_update') ORDER BY trigger_name;

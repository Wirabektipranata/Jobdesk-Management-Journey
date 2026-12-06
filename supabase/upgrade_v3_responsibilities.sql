-- JourneyFX V3 / approved PIC responsibility change, 30 November 2026.
-- Run manually in SQL Editor (Database) AFTER backup and staging review.
-- No auth account, role, member ID, task assignment or historical row is deleted.
BEGIN;
LOCK TABLE public.team_members, public.projects, public.tasks IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
 IF (SELECT count(*) FROM public.team_members WHERE id IN ('ara','depri') AND is_active)=2
 AND EXISTS (SELECT 1 FROM public.projects WHERE id='PRJ-002' AND name='Client & Onboarding' AND pic_id IN ('ara','depri') AND is_active)
 AND EXISTS (SELECT 1 FROM public.projects WHERE id='PRJ-003' AND name='Administration & Finance' AND pic_id IN ('ara','depri') AND is_active)
 THEN NULL;
 ELSE RAISE EXCEPTION 'Unexpected master data; review before migration';
 END IF;
 IF EXISTS (SELECT 1 FROM public.tasks WHERE status NOT IN ('Completed','Cancelled')
   AND ((project_id='PRJ-002' AND pic_id='depri') OR (project_id='PRJ-003' AND pic_id='ara')))
 THEN RAISE EXCEPTION 'Open tasks require explicit handover before switching division owners. Review handover query below.';
 END IF;
END $$;

UPDATE public.team_members SET
 division='Client & Onboarding',
 jobdesk=ARRAY['Pelayanan anggota','Live Streaming','Registrasi','Follow-up','Welcome & pendampingan anggota baru','Moderasi','Pengarsipan dokumen & data'],
 education_responsibility='Onboarding, platform & cara bergabung'
WHERE id='ara' AND is_active;

UPDATE public.team_members SET
 division='Administration & Finance',
 jobdesk=ARRAY['Administrasi','Database anggota','Keuangan','Rekap & laporan keuangan komunitas','Project Website EA, coding & pengembangan','Survei & masukan anggota'],
 education_responsibility='Tata kelola & keuangan komunitas'
WHERE id='depri' AND is_active;

-- Keep stable project identifiers and task history; switch project ownership only.
UPDATE public.projects SET pic_id='ara',
 description='Pelayanan anggota, registrasi, follow-up, onboarding, moderasi, live streaming dan pengarsipan dokumen.'
WHERE id='PRJ-002';
UPDATE public.projects SET pic_id='depri',
 description='Administrasi, database anggota, keuangan, laporan, pengembangan Website EA dan survei anggota.'
WHERE id='PRJ-003';
COMMIT;

-- Post-migration verification (read-only).
SELECT m.id,m.name,m.division,m.organization_role,m.user_id,
 cardinality(m.jobdesk) AS jobdesk_count,p.id AS project_id,p.name AS project_name
FROM public.team_members m
LEFT JOIN public.projects p ON p.pic_id=m.id AND p.is_active
WHERE m.is_active ORDER BY m.id,p.id;

-- Handover query (also safe to run separately BEFORE migration).
SELECT id,title,project_id,pic_id,status,deadline
FROM public.tasks WHERE status NOT IN ('Completed','Cancelled')
AND ((project_id='PRJ-002' AND pic_id='depri') OR (project_id='PRJ-003' AND pic_id='ara'))
ORDER BY deadline,id;

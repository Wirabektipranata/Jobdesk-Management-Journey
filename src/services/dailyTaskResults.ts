import {MAX_FILE_SIZE, fileTypes, safeLink} from './deliverableValidation';
import {requireSupabase} from './supabase';
import type {Attachment, DailyTaskEntry, DailyTaskStatus} from './domain';

export const dailyResultBucket = 'journeyfx-daily-task-files';
const resultTypes: Record<string, string> = {
  pdf: fileTypes.pdf,
  mp4: fileTypes.mp4,
  webm: 'video/webm',
  mov: 'video/quicktime',
};

export function validateDailyResult(link: string, file: File | null, attachments: readonly Attachment[],
  status: DailyTaskStatus, existing?: DailyTaskEntry) {
  if (link && !safeLink(link)) throw new Error('Masukkan link HTTP atau HTTPS yang valid.');
  if (file) {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!Object.hasOwn(resultTypes, ext) || file.size === 0 || file.size > MAX_FILE_SIZE || file.name.length > 250) {
      throw new Error('Gunakan PDF, MP4, WebM, atau MOV dengan ukuran maksimal 20 MB.');
    }
    if (attachments.length >= 5) throw new Error('Maksimal lima file per aktivitas.');
  }
  const legacyCompletion = existing?.status === 'completed' && !existing.result_link;
  if (status === 'completed' && !link && !file && !attachments.length && !legacyCompletion) {
    throw new Error('Tambahkan PDF, video, atau link sebelum menandai tugas selesai.');
  }
}

export async function saveDailyTaskResult(input: {
  date: string; picId: string; activity: string; status: DailyTaskStatus;
  note: string; existing?: DailyTaskEntry; link: string; file: File | null; userId: string;
}): Promise<DailyTaskEntry> {
  const {date, picId, activity, status, note, existing, link, file, userId} = input;
  validateDailyResult(link, file, existing?.result_files ?? [], status, existing);
  const client = requireSupabase();
  const bucket = client.storage.from(dailyResultBucket);
  let uploaded: Attachment | null = null;
  try {
    if (file) {
      const ext = file.name.split('.').pop()!.toLowerCase();
      const path = `${userId}/${date}/${crypto.randomUUID()}.${ext}`;
      const {error} = await bucket.upload(path, file, {contentType: resultTypes[ext], upsert: false});
      if (error) throw error;
      uploaded = {path, name: file.name};
    }
    const {data, error} = await client.rpc('save_daily_task_result', {
      p_pic_id: picId, p_work_date: date, p_activity: activity, p_status: status,
      p_note: note, p_expected_updated_at: existing?.updated_at ?? null,
      p_link: link, p_file_path: uploaded?.path ?? null, p_file_name: uploaded?.name ?? null,
    }).single();
    if (error) throw error;
    return data as DailyTaskEntry;
  } catch (error) {
    if (uploaded) {
      try {
        await bucket.remove([uploaded.path]);
      } catch {
        // Storage policies prevent cleanup of an upload already attached to a saved entry.
      }
    }
    throw error;
  }
}

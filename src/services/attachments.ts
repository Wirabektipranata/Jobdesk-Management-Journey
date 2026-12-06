import {requireSupabase} from './supabase';
import type {Attachment} from './domain';

export async function downloadAttachment(bucket: string, file: Attachment) {
  const {data, error} = await requireSupabase().storage.from(bucket).download(file.path);
  if (error) throw error;
  if (!data) throw new Error('File tidak tersedia.');
  const url = URL.createObjectURL(data);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

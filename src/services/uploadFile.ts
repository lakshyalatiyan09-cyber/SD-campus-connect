import { supabase } from '../supabaseClient';

export async function uploadToBucket(
  bucketName: 'resources-files' | 'lost-found-images',
  file: File | Blob,
  originalName = 'upload.bin'
): Promise<string> {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }

  const maxBytes = 5 * 1024 * 1024; // 5 MB
  if (file.size > maxBytes) {
    throw new Error('File size 5 MB se kam honi chahiye.');
  }

  const ext = originalName.includes('.')
    ? originalName.split('.').pop()?.toLowerCase() || 'bin'
    : 'bin';

  const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(bucketName)
    .upload(fileName, file, { upsert: false });

  if (uploadError) throw uploadError;

  const { data } = supabase.storage
    .from(bucketName)
    .getPublicUrl(fileName);

  return data.publicUrl;
}
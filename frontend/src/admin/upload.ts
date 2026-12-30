import { startUpload } from '@/api/sdk.gen';
import type { UploadIn } from '@/api/types.gen';
import { zUploadIn } from '@/api/zod.gen';
import { check, errorsFrom } from '@/lib/forms';

export interface Sent {
  key: string;
  /** Works in this browser only, until the form is saved. */
  url: string;
}

/** Sends one photo straight from the browser to the photo storage. Throws a sentence the admin can read. */
export async function sendPhoto(file: File): Promise<Sent> {
  const { data: body, errors } = check(zUploadIn, { mimeType: file.type, sizeBytes: file.size });
  if (errors)
    throw new Error(errors.mimeType ? `${file.name}: use a JPG, PNG, WebP or AVIF photo` : `${file.name} is larger than 15 MB`);
  const { data, error: refused } = await startUpload({ body: body as UploadIn });
  if (!data) throw new Error(Object.values(errorsFrom(refused))[0]);
  const sent = await fetch(data.url, { method: 'PUT', body: file, headers: data.headers });
  if (!sent.ok) throw new Error(`${file.name} could not be uploaded. Please try again`);
  return { key: data.key, url: URL.createObjectURL(file) };
}

import AdminPhotosUpdateClient from '@/admin/AdminPhotosUpdateClient';
import { AI_CONTENT_GENERATION_ENABLED } from '@/app/config';
import { getPhotosInNeedOfUpdate } from '@/photo/query';
import { connection } from 'next/server';

export const maxDuration = 60;

export default async function AdminUpdatesPage() {
  // Lists can be too large to prerender when many photos need updates
  await connection();

  const photos = await getPhotosInNeedOfUpdate()
    // Blur data is omitted to keep large lists lightweight
    .then(photos => photos.map(photo => ({ ...photo, blurData: undefined })))
    .catch(() => []);

  return (
    <AdminPhotosUpdateClient {...{
      photos,
      hasAiContentGeneration: AI_CONTENT_GENERATION_ENABLED,
    }} />
  );
}

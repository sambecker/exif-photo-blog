import { auth } from '@/auth/server';
import { getStorageUploadUrlsNoStore } from '@/platforms/storage/cache';

export const runtime = 'nodejs';

// Pending /admin/uploads files, addable via POST /api/import/add
export async function GET() {
  if (!(await auth())?.user) {
    return new Response('Unauthorized', { status: 401 });
  }
  const uploads = await getStorageUploadUrlsNoStore();
  return Response.json(
    { uploads: uploads.map(({ url, uploadedAt }) => ({ url, uploadedAt })) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

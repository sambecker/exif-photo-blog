import { auth } from '@/auth/server';
import { getPhoto, updatePhoto } from '@/photo/query';
import { convertPhotoToPhotoDbInsert } from '@/photo';
import {
  applyPhotoEdit,
  formatPhotoForApi,
  PHOTO_EDIT_SCHEMA,
} from '@/photo/edit';
import { getAlbumTitlesForPhoto } from '@/album/query';
import { addAlbumTitlesToPhoto } from '@/album/server';
import { revalidateAllKeysAndPaths } from '@/cache';

export const runtime = 'nodejs';

type Context = { params: Promise<{ photoId: string }> };

const NO_STORE = { headers: { 'Cache-Control': 'no-store' } };

export async function GET(_: Request, { params }: Context) {
  if (!(await auth())?.user) {
    return new Response('Unauthorized', { status: 401 });
  }
  const photo = await getPhoto((await params).photoId, true);
  if (!photo) {
    return new Response('Photo not found', { status: 404 });
  }
  const albums = await getAlbumTitlesForPhoto(photo.id);
  return Response.json(formatPhotoForApi(photo, albums), NO_STORE);
}

export async function PATCH(request: Request, { params }: Context) {
  if (!(await auth())?.user) {
    return new Response('Unauthorized', { status: 401 });
  }

  const requestContentType = request.headers.get('content-type') ?? '';
  if (
    requestContentType.split(';')[0].trim().toLowerCase() !==
    'application/json'
  ) {
    return new Response('Expected application/json', { status: 415 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return new Response('Invalid JSON', { status: 400 });
  }
  const result = PHOTO_EDIT_SCHEMA.safeParse(json);
  if (!result.success) {
    return new Response(
      `Invalid edit: ${result.error.issues.map(i => i.message).join(', ')}`,
      { status: 400 },
    );
  }

  const existing = await getPhoto((await params).photoId, true);
  if (!existing) {
    return new Response('Photo not found', { status: 404 });
  }
  const photo = applyPhotoEdit(existing, result.data);
  await updatePhoto(convertPhotoToPhotoDbInsert(photo));
  if (result.data.albums) {
    await addAlbumTitlesToPhoto(
      result.data.albums.map(album => album.trim()).filter(Boolean),
      photo.id,
    );
  }
  revalidateAllKeysAndPaths();

  const albums = await getAlbumTitlesForPhoto(photo.id);
  return Response.json(formatPhotoForApi(photo, albums), NO_STORE);
}

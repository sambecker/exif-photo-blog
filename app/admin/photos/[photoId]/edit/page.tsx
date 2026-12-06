import { redirect } from 'next/navigation';
import {
  getPhotoNoStore,
  getUniqueCamerasCached,
  getUniqueFilmsCached,
  getUniqueLensesCached,
  getUniqueRecipesCached,
  getUniqueTagsCached,
} from '@/photo/cache';
import {
  getAlbumTitlesForPhotoCached,
  getAlbumsWithMetaCached,
} from '@/album/cache';
import { PATH_ADMIN } from '@/app/path';
import PhotoEditPageClient from '@/photo/PhotoEditPageClient';
import {
  AI_CONTENT_GENERATION_ENABLED,
  BLUR_ENABLED,
  HAS_LOCATION_SERVICES,
} from '@/app/config';
import { blurImageForPhotoUrl, resizeImageForPhotoUrl } from '@/photo/server';
import { getStorageUrlsForPhoto } from '@/photo/storage';

export default async function PhotoEditPage({
  params,
}: {
  params: Promise<{ photoId: string }>
}) {
  const { photoId } = await params;

  const [
    photo,
    photoAlbumTitles,
    albums,
    uniqueTags,
    uniqueRecipes,
    uniqueFilms,
    uniqueCameras,
    uniqueLenses,
  ] = await Promise.all([
    getPhotoNoStore(photoId, true),
    getAlbumTitlesForPhotoCached(photoId),
    getAlbumsWithMetaCached(),
    getUniqueTagsCached(),
    getUniqueRecipesCached(),
    getUniqueFilmsCached(),
    getUniqueCamerasCached(true),
    getUniqueLensesCached(true),
  ]);

  if (!photo) { redirect(PATH_ADMIN); }

  const photoStorageUrls = await getStorageUrlsForPhoto(photo);

  const hasAiContentGeneration = AI_CONTENT_GENERATION_ENABLED;
  
  // Only generate image thumbnails when AI generation is enabled
  const imageThumbnailBase64 = AI_CONTENT_GENERATION_ENABLED
    ? await resizeImageForPhotoUrl(photo.url)
    : '';

  const blurData = BLUR_ENABLED
    ? await blurImageForPhotoUrl(photo.url)
    : '';

  return (
    <PhotoEditPageClient {...{
      photo,
      photoStorageUrls,
      photoAlbumTitles,
      albums,
      uniqueTags,
      uniqueRecipes,
      uniqueFilms,
      uniqueCameras,
      uniqueLenses,
      hasAiContentGeneration,
      imageThumbnailBase64,
      blurData,
      hasLocationServices: HAS_LOCATION_SERVICES,
    }} />
  );
};

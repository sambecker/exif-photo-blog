import { z } from 'zod';
import type { Photo } from '.';
import { isTagFavs, TAG_FAVS } from '@/tag';
import { convertStringToArray } from '@/utility/string';
import {
  getVisibilityFromPhoto,
  VISIBILITY_VALUES,
} from './visibility';
import { resolveOptimizedPhotoUrlForSize } from './storage/optimized';

// Partial photo edit accepted by PATCH /api/photos/[photoId]
export const PHOTO_EDIT_SCHEMA = z.object({
  title: z.string().optional(),
  caption: z.string().optional(),
  semanticDescription: z.string().optional(),
  // Replaces all tags (favorite is preserved unless set explicitly)
  tags: z.array(z.string()).optional(),
  // Replaces all albums, creating missing ones by title
  albums: z.array(z.string()).optional(),
  visibility: z.enum(VISIBILITY_VALUES).optional(),
  favorite: z.boolean().optional(),
}).strict();

export type PhotoEdit = z.infer<typeof PHOTO_EDIT_SCHEMA>;

const emptyToUndefined = (value: string) => value.trim() || undefined;

export const applyPhotoEdit = (photo: Photo, edit: PhotoEdit): Photo => {
  const favorite = edit.favorite ?? photo.tags.some(isTagFavs);
  const tags = (edit.tags
    ? convertStringToArray(edit.tags.join(','))
    : photo.tags
  ).filter(tag => tag && !isTagFavs(tag));
  if (favorite) { tags.push(TAG_FAVS); }

  const visibility = edit.visibility ?? getVisibilityFromPhoto(photo);

  return {
    ...photo,
    ...edit.title !== undefined && {
      title: emptyToUndefined(edit.title) },
    ...edit.caption !== undefined && {
      caption: emptyToUndefined(edit.caption) },
    ...edit.semanticDescription !== undefined && {
      semanticDescription: emptyToUndefined(edit.semanticDescription) },
    tags: [...new Set(tags)],
    hidden: visibility === 'private',
    excludeFromFeeds: visibility === 'exclude',
  };
};

// Editable fields plus context an agent needs to describe a photo
export const formatPhotoForApi = (photo: Photo, albums: string[]) => ({
  id: photo.id,
  url: photo.url,
  previewUrl: resolveOptimizedPhotoUrlForSize(photo.url, 640) ?? photo.url,
  title: photo.title ?? '',
  caption: photo.caption ?? '',
  semanticDescription: photo.semanticDescription ?? '',
  tags: photo.tags.filter(tag => !isTagFavs(tag)),
  favorite: photo.tags.some(isTagFavs),
  albums,
  visibility: getVisibilityFromPhoto(photo),
  takenAt: photo.takenAt,
  takenAtNaive: photo.takenAtNaive,
  locationName: photo.locationName,
  recipeTitle: photo.recipeTitle,
  film: photo.film,
  camera: [photo.make, photo.model].filter(Boolean).join(' ') || undefined,
  lens: [photo.lensMake, photo.lensModel].filter(Boolean).join(' ')
    || undefined,
  exif: {
    focalLength: photo.focalLengthFormatted,
    aperture: photo.fNumberFormatted,
    exposureTime: photo.exposureTimeFormatted,
    iso: photo.isoFormatted,
  },
});

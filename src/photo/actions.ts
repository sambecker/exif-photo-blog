'use server';

import {
  insertPhoto,
  deletePhotoTagGlobally,
  updatePhoto,
  updatePhotoTitleCaption,
  renamePhotoTagGlobally,
  setPhotoVisibilityForIds,
  getPhoto,
  getPhotos,
  addTagsToPhotos,
  getUniqueTags,
  getPhotoRecipeFieldsForTitle,
  updateRecipeTitleForPhoto,
  renamePhotoRecipeGlobally,
  getRecipeRenameCount,
  getRecipeDataForTitle,
  updateColorDataForPhoto,
  getColorDataForPhotos,
  getPhotoIds,
} from '@/photo/query';
import {
  PhotoQueryOptions,
  areOptionsSensitive,
  getPhotoOptionsCountForPath,
} from '@/db';
import {
  PhotoFormData,
  convertFormDataToPhotoDbInsert,
  convertPhotoToFormData,
} from './form';
import { redirect } from 'next/navigation';
import {
  deleteFile,
  getFileNamePartsFromStorageUrl,
} from '@/platforms/storage';
import {
  revalidateAdminPaths,
  revalidateAllKeysAndPaths,
  revalidatePhotosKey,
  revalidateRecipesKey,
  revalidateTagsKey,
} from '@/cache';
import { revalidatePhoto, getPhotosCached } from './cache';
import {
  PATH_ADMIN_PHOTOS,
  PATH_ADMIN_RECIPES,
  PATH_ADMIN_TAGS,
  PATH_ROOT,
  pathForPhoto,
  pathForTag,
} from '@/app/path';
import {
  blurImageForPhotoUrl,
  convertFormDataToPhotoDbInsertAndLookupRecipeTitle,
  deletePhotoAndFiles,
  extractImageDataFromBlobPath,
  getAutoRecipeTitle,
  propagateRecipeTitleIfNecessary,
  shouldPreserveRecipeTitle,
} from './server';
import { TAG_FAVS, isPhotoFav, isTagFavs } from '@/tag';
import { convertPhotoToPhotoDbInsert, Photo, PhotoDbInsert } from '.';
import { runAuthenticatedAdminServerAction } from '@/auth/server';
import { AiImageQuery, getAiImageQuery } from './ai';
import { streamOpenAiImageQuery } from '@/platforms/openai';
import {
  AI_CONTENT_GENERATION_ENABLED,
  BLUR_ENABLED,
} from '@/app/config';
import { generateAiImageQueries } from './ai/server';
import { createStreamableValue } from '@ai-sdk/rsc';
import {
  convertUploadToPhoto,
  storeOptimizedPhotosForUrl,
  storeOptimizedPhotosForUrlIfMissing,
} from './storage/server';
import { UrlAddStatus } from '@/admin/AdminUploadsClient';
import { after } from 'next/server';
import {
  getColorFieldsForImageUrl,
  getColorFieldsForPhotoDbInsert,
  getColorFromAI,
} from '@/photo/color/server';
import {
  getKeyColorFromColorData,
  getKeyColorFromPhoto,
} from '@/photo/color/client';
import { shouldBackfillPhotoStorage } from './update/server';
import { getAlbumTitlesFromFormData } from '@/album/form';
import {
  addAlbumTitlesToPhoto,
  createAlbumsAndGetIds,
  upgradeTagToAlbum,
} from '@/album/server';
import { addPhotoAlbumIds } from '@/album/query';
import {
  getOptimizedPhotoFileMeta,
  getStorageUrlsForPhoto,
} from './storage';
import type { VisibilityValue } from './visibility';
import { addUpload } from './add-upload';
import {
  COMMAND_K_PHOTO_LIMIT,
  getPhotosQueryData,
} from '@/query/data';
import { isOmSystemCamera }
  from '@/platforms/om-system/recipe';

import { isOmRecipeData, parseRecipeData } from '@/recipe/serialization';
import { createRecipeHashKey } from '@/recipe/server';
import { parameterize } from '@/utility/string';

// Private actions

export const createPhotoAction = async (
  formData: FormData,
  redirectPath = PATH_ADMIN_PHOTOS,
) =>
  runAuthenticatedAdminServerAction(async () => {
    const shouldStripGpsData = formData.get('shouldStripGpsData') === 'true';

    const photo =
      await convertFormDataToPhotoDbInsertAndLookupRecipeTitle(formData);

    // Title the photo would have been given without user input
    const previousRecipeTitle =
      await getAutoRecipeTitle(photo.recipeData, photo.film);

    const albumTitles = getAlbumTitlesFromFormData(formData);

    const updatedUrl = await convertUploadToPhoto({
      uploadUrl: photo.url,
      shouldStripGpsData,
    });
    
    if (updatedUrl) {
      photo.url = updatedUrl;
      await insertPhoto(photo);
      await addAlbumTitlesToPhoto(albumTitles, photo.id, false);
      await propagateRecipeTitleIfNecessary(
        formData,
        photo,
        previousRecipeTitle,
      );
      revalidateAllKeysAndPaths();
      redirect(redirectPath);
    }
  });

export const addUploadAction = async (args: Parameters<typeof addUpload>[0]) =>
  runAuthenticatedAdminServerAction(async () => {
    await addUpload(args);
  });

// Batches stop starting new photos past this point, leaving
// headroom within `maxDuration` (60s) for large originals,
// and clients resubmit whatever wasn't processed
const BATCH_TIME_BUDGET_MS = 30_000;

const isBatchOverTimeBudget = (startedAt: number) =>
  Date.now() - startedAt > BATCH_TIME_BUDGET_MS;

export const addUploadsAction = async ({
  uploadUrls,
  uploadTitles,
  shouldRevalidateAllKeysAndPaths = true,
  albumTitles,
  tags,
  favorite,
  hidden,
  excludeFromFeeds,
  takenAtLocal,
  takenAtNaiveLocal,
}: Omit<
  Parameters<typeof addUpload>[0],
  'url' | 'onStreamUpdate' | 'onFinish' | 'albumIds'
> & {
  uploadUrls: string[]
  uploadTitles: string[]
  shouldRevalidateAllKeysAndPaths?: boolean
  albumTitles?: string[]
}) =>
  runAuthenticatedAdminServerAction(async () => {
    const PROGRESS_TASK_COUNT = AI_CONTENT_GENERATION_ENABLED ? 5 : 4;

    const addedUploadUrls: string[] = [];
    let currentUploadUrl = '';
    let progress = 0;

    const stream = createStreamableValue<Omit<UrlAddStatus, 'fileName'>>();

    const streamUpdate = (
      statusMessage: string,
      status: UrlAddStatus['status'] = 'adding',
    ) =>
      stream.update({
        url: currentUploadUrl,
        status,
        statusMessage,
        progress: ++progress / PROGRESS_TASK_COUNT,
      });

    const uniqueTags = await getUniqueTags();

    const albumIds = albumTitles
      ? await createAlbumsAndGetIds(albumTitles)
      : [];

    const startedAt = Date.now();

    (async () => {
      try {
        for (const [index, url] of uploadUrls.entries()) {
          if (index > 0 && isBatchOverTimeBudget(startedAt)) { break; }
          currentUploadUrl = url;
          progress = 0;
          const title = uploadTitles[index];
          streamUpdate('Parsing EXIF data');

          await addUpload({
            url,
            title,
            albumIds,
            tags,
            favorite,
            hidden,
            excludeFromFeeds,
            takenAtLocal,
            takenAtNaiveLocal,
            uniqueTags,
            onStreamUpdate: streamUpdate,
            onFinish: () => {
              addedUploadUrls.push(url);
            },
          });
        };
      } catch (error: any) {
        // eslint-disable-next-line @stylistic/max-len
        stream.error(`${error.message} (${addedUploadUrls.length} of ${uploadUrls.length} photos successfully added)`);
      }
      stream.done();
    })();

    if (shouldRevalidateAllKeysAndPaths) {
      after(revalidateAllKeysAndPaths);
    }

    return stream.value;
  });

export const updatePhotoAction = async (
  formData: FormData,
  redirectPath = PATH_ADMIN_PHOTOS,
) =>
  runAuthenticatedAdminServerAction(async () => {
    const photo =
      await convertFormDataToPhotoDbInsertAndLookupRecipeTitle(formData);

    const previousRecipeTitle = await getPhoto(photo.id, true)
      .then(existingPhoto => existingPhoto?.recipeTitle);

    const albumTitles = getAlbumTitlesFromFormData(formData);
    await addAlbumTitlesToPhoto(albumTitles, photo.id);
   
    let urlToDelete: string | undefined;
    if (await shouldBackfillPhotoStorage(photo)) {
      const url = await convertUploadToPhoto({
        uploadUrl: photo.url,
        shouldDeleteOrigin: false,
      });
      if (url) {
        urlToDelete = photo.url;
        photo.url = url;
      }
    } else {
      await storeOptimizedPhotosForUrlIfMissing(photo.url)
        .catch(e => console.log(
          `Error storing missing optimized files for ${photo.url}`, e,
        ));
    }

    await updatePhoto(photo)
      .then(async () => {
        if (urlToDelete) {
          await deleteFile(urlToDelete);
        }
        await propagateRecipeTitleIfNecessary(
          formData,
          photo,
          previousRecipeTitle,
        );
      });

    revalidateAllKeysAndPaths();
    redirect(redirectPath);
  });

export const toggleFavoritePhotoAction = async (
  photoId: string,
  shouldRedirect?: boolean,
) =>
  runAuthenticatedAdminServerAction(async () => {
    const photo = await getPhoto(photoId);
    if (photo) {
      const { tags } = photo;
      photo.tags = isPhotoFav(photo)
        ? tags.filter(tag => !isTagFavs(tag))
        : [...tags, TAG_FAVS];
      await updatePhoto(convertPhotoToPhotoDbInsert(photo));
      revalidateAllKeysAndPaths();
      if (shouldRedirect) {
        redirect(pathForPhoto({ photo: photoId }));
      }
    }
  });

export const setPhotoVisibilityAction = async (
  photoId: string,
  visibility: VisibilityValue,
  redirectPath?: string,
) =>
  runAuthenticatedAdminServerAction(async () => {
    const photo = await getPhoto(photoId, true);
    if (photo) {
      photo.hidden = visibility === 'private';
      photo.excludeFromFeeds = visibility === 'exclude';
      await updatePhoto(convertPhotoToPhotoDbInsert(photo));
      revalidateAllKeysAndPaths();
    }
    if (redirectPath) { redirect(redirectPath); }
  });

export const deletePhotoAction = async (
  photoId: string,
  photoUrl: string,
  shouldRedirect?: boolean,
) =>
  runAuthenticatedAdminServerAction(async () => {
    await deletePhotoAndFiles(photoId, photoUrl);
    revalidateAllKeysAndPaths();
    if (shouldRedirect) {
      redirect(PATH_ROOT);
    }
  });

export const deletePhotoTagGloballyFormAction = async (formData: FormData) =>
  runAuthenticatedAdminServerAction(async () => {
    const tag = formData.get('tag') as string;
    await deletePhotoTagGlobally(tag);
    revalidatePhotosKey();
    revalidateAdminPaths();
  });

export const deletePhotoTagGloballyAction = async (
  tag: string,
  currentPath?: string,
) =>
  runAuthenticatedAdminServerAction(async () => {
    await deletePhotoTagGlobally(tag);
    revalidateAllKeysAndPaths();
    if (currentPath === pathForTag(tag)) {
      redirect(PATH_ROOT);
    }
  });

export const renamePhotoTagGloballyAction = async (formData: FormData) =>
  runAuthenticatedAdminServerAction(async () => {
    const tag = formData.get('tag') as string;
    const updatedTag = formData.get('updatedTag') as string;

    if (tag && updatedTag && tag !== updatedTag) {
      await renamePhotoTagGlobally(tag, updatedTag);
      revalidatePhotosKey();
      revalidateTagsKey();
      redirect(PATH_ADMIN_TAGS);
    }
  });

export const upgradeTagToAlbumAction = async (tag: string) =>
  runAuthenticatedAdminServerAction(async () =>
    upgradeTagToAlbum(tag).then(revalidateAllKeysAndPaths),
  );

export const getRecipeRenameCountAction = async (
  ...args: Parameters<typeof getRecipeRenameCount>
) =>
  runAuthenticatedAdminServerAction(async () => {
    const [{ title, ...rename }] = args;
    return await getRecipeRenameCount({
      ...rename,
      title: parameterize(title),
    });
  });

export const getRecipeHashKeyAction = async (recipeData?: string) =>
  runAuthenticatedAdminServerAction(async () =>
    createRecipeHashKey(recipeData),
  );

export const getRecipeDataForTitleAction = async (recipeTitle: string) =>
  runAuthenticatedAdminServerAction(async () =>
    await getRecipeDataForTitle(recipeTitle),
  );

export const getAiColorAction = async (url: string) =>
  runAuthenticatedAdminServerAction(async () =>
    await getColorFromAI(url),
  );

export const storeColorDataForPhotoAction = async (
  photoId: string,
  { force }: { force?: boolean } = {},
) =>
  runAuthenticatedAdminServerAction(async () => {
    const photo = await getPhoto(photoId, true);
    if (photo) {
      const oldColor = getKeyColorFromPhoto(photo);
      const colorFields = await getColorFieldsForImageUrl(
        photo.url,
        force ? undefined : photo.colorData,
      );
      if (colorFields) {
        await updatePhoto(convertPhotoToPhotoDbInsert({
          ...photo,
          ...colorFields,
        }));
        revalidatePhoto(photo.id);
        return {
          oldColor,
          newColor: getKeyColorFromColorData(colorFields.colorData),
        };
      }
      revalidatePhoto(photo.id);
    }
  });

export const recalculateColorDataForAllPhotosAction = async () =>
  runAuthenticatedAdminServerAction(async () => {
    const photos = await getColorDataForPhotos();
    for (const { id, url, colorData: _colorData } of photos) {
      const colorFields = await getColorFieldsForPhotoDbInsert(url, _colorData);
      if (colorFields && colorFields.colorSort) {
        await updateColorDataForPhoto(
          id,
          colorFields.colorData,
          colorFields.colorSort,
        );
      }
    }
  });

export const deletePhotoRecipeGloballyAction = async (formData: FormData) =>
  runAuthenticatedAdminServerAction(async () => {
    const recipe = formData.get('recipe') as string;

    // OM photos fall back to generated titles, Fujifilm photos to none
    const photos = await getPhotoRecipeFieldsForTitle(recipe);
    for (const { id, recipe_data } of photos) {
      await updateRecipeTitleForPhoto(
        id,
        createRecipeHashKey(recipe_data ?? undefined),
      );
    }

    revalidatePhotosKey();
    revalidateAdminPaths();
  });

export const renamePhotoRecipeGloballyAction = async (formData: FormData) =>
  runAuthenticatedAdminServerAction(async () => {
    const recipe = formData.get('recipe') as string;
    const updatedRecipe = formData.get('updatedRecipe') as string;

    if (recipe && updatedRecipe && recipe !== updatedRecipe) {
      await renamePhotoRecipeGlobally(recipe, updatedRecipe);
      revalidatePhotosKey();
      revalidateRecipesKey();
      redirect(PATH_ADMIN_RECIPES);
    }
  });

export const regenerateOptimizedFilesForPhotoAction = async (
  photoId: string,
) =>
  runAuthenticatedAdminServerAction(async () => {
    const photo = await getPhoto(photoId, true);
    if (photo) {
      await storeOptimizedPhotosForUrl(photo.url);
      revalidatePhoto(photo.id);
      const { fileNameBase } = getFileNamePartsFromStorageUrl(photo.url);
      return getOptimizedPhotoFileMeta(fileNameBase).length;
    }
  });

// Steps are ordered so an interrupted request never leaves the photo
// pointing at missing files: new files are fully written before the
// record changes, old files are only deleted once the record (and
// optional sync) is committed, and caches are revalidated last
export const replacePhotoStorageAction = async (
  photoId: string,
  updatedStorageUrl: string,
  shouldSync?: boolean,
) =>
  runAuthenticatedAdminServerAction(async () => {
    const photo = await getPhoto(photoId, true);
    
    if (photo) {
      const {
        fileExtension: extension,
      } = getFileNamePartsFromStorageUrl(updatedStorageUrl);

      const {
        formDataFromExif,
        error,
      } = await extractImageDataFromBlobPath(updatedStorageUrl, {
        generateBlurData: BLUR_ENABLED,
        refreshOmRecipe: isOmSystemCamera(photo.make),
      });

      if (error || !formDataFromExif) {
        throw new Error(error ?? 'Could not read replacement image metadata');
      }
      const photoDbInsert = convertFormDataToPhotoDbInsert(formDataFromExif);
      const imageFields: Partial<PhotoDbInsert> = {
        blurData: photoDbInsert.blurData,
        width: photoDbInsert.width,
        height: photoDbInsert.height,
        aspectRatio: photoDbInsert.aspectRatio,
        colorData: photoDbInsert.colorData,
        colorSort: photoDbInsert.colorSort,
        // OM settings describe the new source, including an absent recipe.
        ...(isOmSystemCamera(photo.make) ||
          isOmRecipeData(photo.recipeData) ||
          isOmRecipeData(parseRecipeData(photoDbInsert.recipeData))) && {
          recipeData: photoDbInsert.recipeData,
          recipeTitle: shouldPreserveRecipeTitle(
            photo.recipeTitle,
            photo,
            photoDbInsert,
          )
            ? photo.recipeTitle
            : photoDbInsert.recipeTitle || undefined,
        },
      };

      await storeOptimizedPhotosForUrl(updatedStorageUrl);

      const existingStorageUrls = await getStorageUrlsForPhoto(photo)
        .then(urls => urls.map(({ url }) => url));

      await updatePhoto({
        ...convertPhotoToPhotoDbInsert({
          ...photo,
          url: updatedStorageUrl,
          extension,
        }),
        ...imageFields,
      });

      if (shouldSync) {
        await syncPhoto(photo.id);
      }

      await Promise.all(existingStorageUrls.map(deleteFile));

      if (shouldSync) {
        revalidateAllKeysAndPaths();
      } else {
        revalidatePhoto(photo.id);
      }
    }
  });

export const deleteUploadsAction = async (urls: string[]) =>
  runAuthenticatedAdminServerAction(async () => {
    await Promise.all(urls.map(url => deleteFile(url)));
    if (urls.length > 1) {
      // Only refresh state when deleting multiple uploads
      revalidateAdminPaths();
    }
  });

// Accessed from admin photo edit page
// will not update blur data
export const getExifDataAction = async (
  url: string,
): Promise<Partial<PhotoFormData>> =>
  runAuthenticatedAdminServerAction(async () => {
    const { formDataFromExif } = await extractImageDataFromBlobPath(url);
    if (formDataFromExif) {
      return formDataFromExif;
    } else {
      return {};
    }
  });

// Accessed from admin photo table, will:
// - update EXIF data
// - anonymize storage url if necessary
// - strip GPS data if necessary
// - update blur data (or destroy if blur is disabled)
// - generate AI text data, if enabled, and auto-generated fields are empty
// - recalculate color data/sort if AI or color sort is enabled
export const syncPhotoAction = async (
  photoId: string,
  options?: SyncPhotoOptions,
) =>
  runAuthenticatedAdminServerAction(async () => {
    if (await syncPhoto(photoId, options)) {
      revalidateAllKeysAndPaths();
    }
  });

type SyncPhotoOptions = {
  isBatch?: boolean,
  syncMode?: 'auto' | 'only-missing' | 'overwrite',
  updateMode?: boolean,
};

// Does not revalidate, returns true when the photo was updated
const syncPhoto = async (
  photoId: string, {
    isBatch,
    syncMode = 'auto',
  }: SyncPhotoOptions = {},
) => {
  const photo = await getPhoto(photoId ?? '', true);

  if (photo) {
    const {
      formDataFromExif,
      imageResizedBase64,
      shouldStripGpsData,
      fileBytes,
      error,
    } = await extractImageDataFromBlobPath(photo.url, {
      includeInitialPhotoFields: false,
      generateBlurData: BLUR_ENABLED,
      generateResizedImage: AI_CONTENT_GENERATION_ENABLED,
      updateColorFields: AI_CONTENT_GENERATION_ENABLED,
      refreshOmRecipe: isOmSystemCamera(photo.make),
    });

    if (error) { throw new Error(error); }

    const uniqueTags = await getUniqueTags();

    let urlToDelete: string | undefined;
    if (formDataFromExif) {
      if (await shouldBackfillPhotoStorage(photo) || shouldStripGpsData) {
        // Anonymize storage url on update if necessary by
        // re-running image upload transfer logic
        const url = await convertUploadToPhoto({
          uploadUrl: photo.url,
          fileBytes,
          shouldStripGpsData,
          shouldDeleteOrigin: false,
        });
        if (url) {
          urlToDelete = photo.url;
          photo.url = url;
        }
      } else if (fileBytes) {
        await storeOptimizedPhotosForUrlIfMissing(photo.url, fileBytes);
      }

      const {
        title: atTitle,
        caption: aiCaption,
        tags: aiTags,
        semantic: aiSemanticDescription,
      } = await generateAiImageQueries({
        imageBase64: imageResizedBase64,
        textFieldsToGenerate: photo.updateStatus?.isMissingAiTextFields ?? [],
        isBatch,
        uniqueTags,
      });

      const formDataFromPhoto = convertPhotoToFormData(photo);

      Object.entries(formDataFromExif).forEach(([field, value]) => {
        if (field === 'recipeTitle' && shouldPreserveRecipeTitle(
          photo.recipeTitle, photo, formDataFromExif,
        )) {
          delete formDataFromExif.recipeTitle;
          return;
        }
        if ((isOmSystemCamera(photo.make) ||
          isOmRecipeData(parseRecipeData(formDataFromExif.recipeData))) &&
          (field === 'recipeData' || field === 'recipeTitle')) {
          // OM settings always reflect the current source image.
          return;
        }
        if (field === 'blurData' && value) {
          // Blur data is derived from pixels, so always refreshed
          return;
        }
        const existingValue =
          formDataFromPhoto[field as keyof PhotoFormData];
        switch (syncMode) {
          case 'auto':
            // Remove all fields already present in formDataFromPhoto
            if (existingValue !== undefined) {
              delete formDataFromExif[field as keyof PhotoFormData];
            }
            break;
          case 'only-missing':
            // Avoid overwriting fields with null data
            if (existingValue !== undefined && !value) {
              delete formDataFromExif[field as keyof PhotoFormData];
            }
            break;
        }
      });

      const photoFormDbInsert =
        await convertFormDataToPhotoDbInsertAndLookupRecipeTitle({
          ...formDataFromPhoto,
          ...formDataFromExif,
          ...!BLUR_ENABLED && { blurData: undefined },
          ...!photo.title && { title: atTitle },
          ...!photo.caption && { caption: aiCaption },
          ...photo.tags.length === 0 && { tags: aiTags },
          ...!photo.semanticDescription &&
            { semanticDescription: aiSemanticDescription },
        });

      await updatePhoto(photoFormDbInsert)
        .then(async () => {
          if (urlToDelete) { await deleteFile(urlToDelete); }
        });

      return true;
    }
  }

  return false;
};

export const syncPhotosAction = async (photosToSync: {
  photoId: string,
  onlySyncColorData?: boolean,
}[]) =>
  runAuthenticatedAdminServerAction(async () => {
    const startedAt = Date.now();
    const syncedPhotoIds: string[] = [];
    for (const { photoId, onlySyncColorData } of photosToSync) {
      if (
        syncedPhotoIds.length > 0 &&
        isBatchOverTimeBudget(startedAt)
      ) { break; }
      await (onlySyncColorData
        ? storeColorDataForPhotoAction(photoId)
        : syncPhoto(photoId, { isBatch: true }));
      syncedPhotoIds.push(photoId);
    }
    revalidateAllKeysAndPaths();
    return syncedPhotoIds;
  });

export const clearCacheAction = async () =>
  runAuthenticatedAdminServerAction(revalidateAllKeysAndPaths);

export const streamAiImageQueryAction = async (
  imageBase64: string,
  query: AiImageQuery,
  existingTitle?: string,
) =>
  runAuthenticatedAdminServerAction(async () => {
    const existingTags = await getUniqueTags();
    return streamOpenAiImageQuery(
      imageBase64,
      getAiImageQuery(query, existingTitle, existingTags),
    );
  });

export const getImageBlurAction = async (url: string) =>
  runAuthenticatedAdminServerAction(() => blurImageForPhotoUrl(url));

// Batch actions

export const getPhotoOptionsCountForPathAction = async (path: string) =>
  runAuthenticatedAdminServerAction(async () =>
    getPhotoOptionsCountForPath(path),
  );

export const batchPhotoAction = async ({
  photoIds: _photoIds = [],
  photoOptions,
  tags = [],
  albumTitles = [],
  visibility,
  action,
}: {
  photoIds?: string[]
  photoOptions?: PhotoQueryOptions
  tags?: string[]
  albumTitles?: string[]
  visibility?: VisibilityValue
  action?: 'favorite' | 'delete'
}) => runAuthenticatedAdminServerAction(async () => {
  const photoIds = _photoIds.length > 0
    ? _photoIds
    : photoOptions !== undefined
      ? await getPhotoIds(photoOptions)
      : [];

  if (tags.length > 0) {
    await addTagsToPhotos(tags, photoIds);
  }
  if (albumTitles.length > 0) {
    const albumIds = await createAlbumsAndGetIds(albumTitles);
    await addPhotoAlbumIds(photoIds, albumIds);
  }
  if (visibility !== undefined) {
    await setPhotoVisibilityForIds(
      photoIds,
      visibility === 'private',
      visibility === 'exclude',
    );
  }
  switch (action) {
    case 'favorite':
      await addTagsToPhotos([TAG_FAVS], photoIds);
      break;
    case 'delete':
      for (const photoId of photoIds) {
        const photo = await getPhoto(photoId, true);
        if (photo) {
          await deletePhotoAndFiles(photoId, photo.url);
        }
      }
      break;
  }

  revalidateAllKeysAndPaths();
});

export const batchUpdatePhotoTitlesAction = async (
  updates: {
    photoId: string
    title: string
    caption: string
  }[],
) => runAuthenticatedAdminServerAction(async () => {
  await updatePhotoTitleCaption(
    updates.map(({ photoId }) => photoId),
    updates.map(({ title }) => title.trim() || null),
    updates.map(({ caption }) => caption.trim() || null),
  );
  revalidateAllKeysAndPaths();
});

export const getPhotoAction = async (photoId: string) =>
  runAuthenticatedAdminServerAction(async () =>
    getPhoto(photoId, true),
  );

// Public/Private actions

export const getPhotosAction = async (
  options: PhotoQueryOptions,
  warmOnly?: boolean,
) => {
  if (warmOnly) {
    return [];
  } else {
    return areOptionsSensitive(options)
      ? runAuthenticatedAdminServerAction(() => getPhotos(options))
      : getPhotos(options);
  }
};

export const getPhotosCachedAction = async (
  options: PhotoQueryOptions,
  warmOnly?: boolean,
) => {
  if (warmOnly) {
    return [];
  } else {
    return areOptionsSensitive(options)
      ? runAuthenticatedAdminServerAction(() => getPhotosCached(options))
      : getPhotosCached(options);
  }
};

// Public actions

export const searchPhotosPublicAction = async (query: string) =>
  getPhotosQueryData({ query, limit: COMMAND_K_PHOTO_LIMIT })
    .then(([photos, { count }]) => ({ photos, count }))
    .catch(e => {
      console.error('Could not query photos', e);
      return { photos: [] as Photo[], count: 0 };
    });

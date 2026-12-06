import {
  copyFile,
  deleteFile,
  getFileNamePartsFromStorageUrl,
  moveFile,
  putFile,
} from '@/platforms/storage';
import {
  fetchImageUrlSafely,
  removeGpsData,
  resizeImageToBytes,
} from '../server';
import {
  doesPhotoUrlHaveLargestOptimizedFile,
  generateRandomFileNameForPhoto,
  getOptimizedPhotoFileMeta,
} from '.';

export const storeOptimizedPhotosForUrl = async (
  url: string,
  _fileBytes?: ArrayBuffer,
) => {
  const fileBytes = _fileBytes
    ? _fileBytes
    : await fetchImageUrlSafely(url);
  const { fileNameBase } = getFileNamePartsFromStorageUrl(url);
  const optimizedPhotoFileMeta = getOptimizedPhotoFileMeta(fileNameBase);
  for (const {
    fileName,
    size,
    quality,
    withoutEnlargement,
  } of optimizedPhotoFileMeta) {
    await putFile(
      await resizeImageToBytes(fileBytes, size, quality, withoutEnlargement),
      fileName,
    );
  }
  return url;
};

// Adds newly introduced sizes without changing storage urls
export const storeOptimizedPhotosForUrlIfMissing = async (
  url: string,
  fileBytes?: ArrayBuffer,
) => {
  if (!await doesPhotoUrlHaveLargestOptimizedFile(url)) {
    await storeOptimizedPhotosForUrl(url, fileBytes);
  }
};

export const convertUploadToPhoto = async ({
  uploadUrl,
  fileBytes: _fileBytes,
  shouldStripGpsData,
  shouldDeleteOrigin = true,
} : {
  uploadUrl: string
  fileBytes?: ArrayBuffer
  shouldStripGpsData?: boolean
  shouldDeleteOrigin?: boolean
}) => {
  const fileNameBase = generateRandomFileNameForPhoto();
  const { fileExtension } = getFileNamePartsFromStorageUrl(uploadUrl);
  const fileName = `${fileNameBase}.${fileExtension}`;
  const fileBytes = _fileBytes
    ? _fileBytes
    : await fetchImageUrlSafely(uploadUrl);
  let promise: Promise<string>;
  if (shouldStripGpsData) {
    const fileWithoutGps = await removeGpsData(fileBytes);
    promise = putFile(fileWithoutGps, fileName)
      .then(async url => {
        if (url && shouldDeleteOrigin) { await deleteFile(uploadUrl); }
        return url;
      });
  } else {
    promise = shouldDeleteOrigin
      ? moveFile(uploadUrl, fileName)
      : copyFile(uploadUrl, fileName);
  }
  // Store optimized photos after original photo is copied/moved
  const updatedUrl = await promise
    .then(async url => storeOptimizedPhotosForUrl(url, fileBytes));

  return updatedUrl;
};

import {
  getNextImageUrlForRequest,
  NextImageSize,
} from '@/platforms/next-image';
import {
  generateFileNameWithId,
  getFileNamePartsFromStorageUrl,
  getSignedUrlForUrl,
  getStorageUrlsForPrefix,
  uploadFileFromClient,
  ClientUploadOptions,
} from '@/platforms/storage';
import { Photo } from '..';
import { fetchBase64ImageFromUrl } from '@/utility/image';
import {
  getOptimizedFileName,
  getOptimizedUrl,
  OPTIMIZED_FILE_SIZES,
  OptimizedSuffix,
  PREFIX_PHOTO,
  resolveOptimizedPhotoUrlForSize,
} from './optimized';
import { IS_PREVIEW } from '@/app/config';

export { resolveOptimizedPhotoUrlForSize };

const PREFIX_UPLOAD = 'upload';

const EXTENSION_DEFAULT = 'jpg';

const OPTIMIZED_SUFFIX_DEFAULT: OptimizedSuffix = 'md';

export const getOptimizedPhotoFileMeta = (fileNameBase: string) =>
  OPTIMIZED_FILE_SIZES.map(({ suffix, ...rest }) => ({
    withoutEnlargement: false,
    ...rest,
    fileName: getOptimizedFileName({ fileNameBase, suffix }),
  }));

export const getOptimizedUrlsFromPhotoUrl = (url: string) => {
  const { urlBase, fileNameBase } = getFileNamePartsFromStorageUrl(url);
  return getOptimizedPhotoFileMeta(fileNameBase).map(({ fileName }) =>
    `${urlBase}/${fileName}`);
};

export const generateRandomFileNameForPhoto = () =>
  generateFileNameWithId(PREFIX_PHOTO);

export const getStorageUploadUrls = () =>
  getStorageUrlsForPrefix(`${PREFIX_UPLOAD}-`);

export const getStoragePhotoUrls = () =>
  getStorageUrlsForPrefix(`${PREFIX_PHOTO}-`);

export const uploadTempPhotoFromClient = (
  file: File | Blob,
  extension = EXTENSION_DEFAULT,
  options?: ClientUploadOptions,
) =>
  uploadFileFromClient(file, PREFIX_UPLOAD, extension, true, options);

export const uploadPhotoFromClient = (
  file: File | Blob,
  extension = EXTENSION_DEFAULT,
  options?: ClientUploadOptions,
) =>
  uploadFileFromClient(file, PREFIX_PHOTO, extension, true, options);

const getSuffixFromNextImageSize = (nextSize: NextImageSize) =>
  OPTIMIZED_FILE_SIZES.find(({ size }) => size === nextSize)?.suffix
    ?? OPTIMIZED_SUFFIX_DEFAULT;

export const getOptimizedPhotoUrl = (
  args: Parameters<typeof getNextImageUrlForRequest>[0] & {
    useNextImage?: boolean
  },
) => {
  const { useNextImage = true } = args;
  const suffix = getSuffixFromNextImageSize(args.size);
  const {
    urlBase,
    fileNameBase,
  } = getFileNamePartsFromStorageUrl(args.imageUrl);
  return useNextImage
    ? getNextImageUrlForRequest(args)
    : getOptimizedUrl({ urlBase, fileNameBase, suffix });
};

const IMAGE_WIDTH_MANIPULATION = 640;

// Fetch small, low-bandwidth images for quick manipulations such as
// generating blur data or image thumbnails for AI text generation.
// Originals are never fetched through `next/image`,
// which rejects large sources on some platforms.
export const fetchPhotoImageForManipulation = async (
  url: string,
): Promise<ArrayBuffer> => {
  const optimizedUrl =
    resolveOptimizedPhotoUrlForSize(url, IMAGE_WIDTH_MANIPULATION);
  if (optimizedUrl) {
    const response = await fetch(optimizedUrl).catch(() => undefined);
    if (response?.ok) { return response.arrayBuffer(); }
  }
  // Fall back to `next/image` for photos without optimized files
  const nextImageUrl = getOptimizedPhotoUrl({
    imageUrl: url,
    addBypassSecret: IS_PREVIEW,
    size: IMAGE_WIDTH_MANIPULATION,
  });
  return fetch(decodeURIComponent(nextImageUrl)).then(res => res.arrayBuffer());
};

export const getOptimizedPhotoUrlForSuffix = (
  url: string,
  suffix: OptimizedSuffix,
) => {
  const { urlBase, fileNameBase } = getFileNamePartsFromStorageUrl(url);
  return getOptimizedUrl({ urlBase, fileNameBase, suffix });
};

const getTestOptimizedPhotoUrl = (url: string) =>
  getOptimizedPhotoUrlForSuffix(url, 'sm');

export const doesPhotoUrlHaveOptimizedFiles = async (url: string) =>
  fetch(getTestOptimizedPhotoUrl(url)).then(res => res.ok);

export const doesPhotoUrlHaveLargestOptimizedFile = async (url: string) =>
  fetch(
    getOptimizedPhotoUrlForSuffix(url, OPTIMIZED_FILE_SIZES.at(-1)!.suffix),
    { method: 'HEAD' },
  ).then(res => res.ok);

export const getStorageUrlsForPhoto = async ({ url }: Photo) => {
  const getSortScoreForUrl = (url: string) => {
    const { fileNameBase } = getFileNamePartsFromStorageUrl(url);
    if (fileNameBase.endsWith('-sm')) { return 1; }
    if (fileNameBase.endsWith('-md')) { return 2; }
    if (fileNameBase.endsWith('-lg')) { return 3; }
    if (fileNameBase.endsWith('-xl')) { return 4; }
    return 0;
  };

  const { fileNameBase } = getFileNamePartsFromStorageUrl(url);

  return getStorageUrlsForPrefix(fileNameBase).then(urls =>
    urls.sort((a, b) => getSortScoreForUrl(a.url) - getSortScoreForUrl(b.url)),
  );
};

export const getDataUrlsForPhotos = async (
  photos: Photo[],
  optimizedSuffix: OptimizedSuffix,
  nextImageWidth: NextImageSize,
  addBypassSecret: boolean,
): Promise<{ id: string, urlData: string }[] | undefined> =>
  Promise.all(photos
    .map(async ({ id, url }) => {
      // Check for optimized image first
      const optimizedUrl = await getSignedUrlForUrl(
        getOptimizedPhotoUrlForSuffix(url, optimizedSuffix),
        'GET',
      );
      const optimizedUrlData = await fetchBase64ImageFromUrl(optimizedUrl);

      if (optimizedUrlData) {
        return { id, urlData: optimizedUrlData };
      } else {
        // Fall back on `next/image` if optimized image is not available
        const nextImageUrl = getOptimizedPhotoUrl({
          imageUrl: url,
          size: nextImageWidth,
          addBypassSecret,
        });
        const nextImageUrlData = await fetchBase64ImageFromUrl(nextImageUrl);
        return { id, urlData: nextImageUrlData };
      }
    }))
    .then(urls => urls.every(({ urlData }) => Boolean(urlData))
      ? urls as { id: string, urlData: string }[]
      // If any url is undefined, return an empty array
      : undefined);

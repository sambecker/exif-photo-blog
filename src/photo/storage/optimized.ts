import { getFileNamePartsFromStorageUrl } from '@/platforms/storage/url';

// Kept free of storage SDK imports so client components can resolve urls

export const PREFIX_PHOTO = 'photo';

const EXTENSION_OPTIMIZED = 'jpg';

export const OPTIMIZED_FILE_SIZES = [{
  suffix: 'sm',
  size: 200,
  quality: 90,
}, {
  suffix: 'md',
  size: 640,
  quality: 90,
}, {
  suffix: 'lg',
  size: 1080,
  quality: 90,
}, {
  // Source for `next/image` re-encoding, so quality is kept high,
  // with headroom for full-frame layouts up to 1280px wide at 2x
  suffix: 'xl',
  size: 2560,
  quality: 95,
  withoutEnlargement: true,
}] as const satisfies {
  suffix: string
  size: number
  quality: number
  withoutEnlargement?: boolean
}[];

export type OptimizedSuffix =
  (typeof OPTIMIZED_FILE_SIZES)[number]['suffix'];

export const getOptimizedFileName = ({
  fileNameBase,
  suffix,
}: {
  fileNameBase: string
  suffix: OptimizedSuffix
}) =>
  `${fileNameBase}-${suffix}.${EXTENSION_OPTIMIZED}`;

export const getOptimizedUrl =({
  urlBase,
  fileNameBase,
  suffix,
}: {
  urlBase: string
  fileNameBase: string
  suffix: OptimizedSuffix
}) =>
  `${urlBase}/${getOptimizedFileName({ fileNameBase, suffix })}`;

export const resolveOptimizedPhotoUrlForSize = (
  url: string,
  maxWidth: number,
): string | undefined => {
  if (!(maxWidth > 0)) { return undefined; }
  const match = OPTIMIZED_FILE_SIZES.find(({ size }) => size >= maxWidth);
  if (!match) { return undefined; }
  const { urlBase, fileNameBase } = getFileNamePartsFromStorageUrl(url);
  if (
    urlBase &&
    fileNameBase.startsWith(`${PREFIX_PHOTO}-`) &&
    !OPTIMIZED_FILE_SIZES.some(s => fileNameBase.endsWith(`-${s.suffix}`))
  ) {
    return getOptimizedUrl({ urlBase, fileNameBase, suffix: match.suffix });
  }
};

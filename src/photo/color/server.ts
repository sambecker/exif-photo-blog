import { convertRgbToOklab, parseHex } from 'culori';
import {
  AI_CONTENT_GENERATION_ENABLED,
  IS_PREVIEW,
} from '@/app/config';
import { FastAverageColor } from 'fast-average-color';
import {
  convertOklchToJsonString,
  generateColorDataFromString,
  Oklch,
  PhotoColorData,
} from './client';
import sharp from 'sharp';
import { extractColors } from 'extract-colors';
import { generateOpenAiImageQuery } from '@/platforms/openai';
import { calculateColorSort } from './sort';
import {
  getOptimizedPhotoUrlForManipulation,
  resolveOptimizedPhotoUrlForSize,
} from '../storage';

const NULL_RGB = { r: 0, g: 0, b: 0 };

export const convertHexToOklch = (hex: string): Oklch => {
  const rgb = parseHex(hex) ?? NULL_RGB;
  const { a, b, l } = convertRgbToOklab(rgb);
  const c = Math.sqrt(a * a + b * b);
  const _h = Math.atan2(b, a) * (180 / Math.PI);
  const h = _h < 0 ? _h + 360 : _h;
  return {
    l: +(l.toFixed(3)),
    c: +(c.toFixed(3)),
    h: +(h.toFixed(3)),
  };
};

const IMAGE_WIDTH_COLOR = 640;

// Originals are never fetched through `next/image`,
// which rejects large sources on some platforms
const getImageForColorAnalysis = async (
  url: string,
  fileBytes?: ArrayBuffer,
): Promise<Buffer> => {
  if (fileBytes) {
    return sharp(fileBytes)
      .rotate()
      .resize({ width: IMAGE_WIDTH_COLOR, withoutEnlargement: true })
      .jpeg()
      .toBuffer();
  }
  const optimizedUrl = resolveOptimizedPhotoUrlForSize(url, IMAGE_WIDTH_COLOR);
  if (optimizedUrl) {
    const response = await fetch(optimizedUrl).catch(() => undefined);
    if (response?.ok) {
      return Buffer.from(await response.arrayBuffer());
    }
  }
  // Fall back to `next/image` for photos without optimized files
  const nextImageUrl = getOptimizedPhotoUrlForManipulation(url, IS_PREVIEW);
  return fetch(decodeURIComponent(nextImageUrl))
    .then(res => res.arrayBuffer())
    .then(buffer => Buffer.from(buffer));
};

const getImageData = async (imageBuffer: Buffer) => {
  const image = sharp(imageBuffer);
  const { width, height } = await image.metadata();
  const buffer = await image.ensureAlpha().raw().toBuffer();
  return {
    data: new Uint8ClampedArray(buffer.buffer),
    width,
    height,
  };
};

const getColorDataFromImage = async (
  image: Buffer,
  isBatch?: boolean,
): Promise<PhotoColorData> => {
  const ai = AI_CONTENT_GENERATION_ENABLED
    ? await getColorFromAIForImage(image, isBatch)
    : undefined;
  const imageData = await getImageData(image);
  // algorithm library: fast-average-color
  const fac = new FastAverageColor();
  const average = convertHexToOklch(
    fac.prepareResult(fac.getColorFromArray4(imageData.data)).hex,
  );
  // algorithm library: extract-colors
  const colors = await extractColors(imageData).then(colors =>
    colors.map(({ hex }) => convertHexToOklch(hex)));
  return {
    ...ai && { ai },
    average,
    colors,
  };
};

export const getColorFieldsForImageUrl = async (
  url: string,
  _colorData?: PhotoColorData,
  isBatch?: boolean,
  // Avoids refetching images already in memory
  fileBytes?: ArrayBuffer,
) => {
  try {
    const colorData = _colorData && _colorData.ai
      ? _colorData
      : await getColorDataFromImage(
        await getImageForColorAnalysis(url, fileBytes),
        isBatch,
      );
    return {
      colorData,
      colorSort: calculateColorSort(colorData),
    };
  } catch {
    console.log('Error fetching image url data', url);
  }
};

// Used when inserting colors into database
export const getColorFieldsForPhotoDbInsert = async (
  ...args: Parameters<typeof getColorFieldsForImageUrl>
) => {
  const { colorData, ...rest } = await getColorFieldsForImageUrl(...args) ?? {};
  if (colorData !== undefined) {
    return {
      colorData: JSON.stringify(colorData),
      ...rest,
    };
  }
};

// Used when preparing colors for form
export const getColorFieldsForPhotoForm = async (
  ...args: Parameters<typeof getColorFieldsForImageUrl>
) => {
  const { colorSort, colorData, ...rest } =
    await getColorFieldsForPhotoDbInsert(...args) ?? {};
  if (colorSort !== undefined) {
    return {
      colorSort: `${colorSort}`,
      colorData,
      keyColor: convertOklchToJsonString(
        generateColorDataFromString(colorData)?.ai,
      ),
      ...rest,
    };
  }
};

export const AI_COLOR_QUERY = `
Does this image have a primary subject color?
If yes, what is the approximate hex color of the subject.
If not, what is the approximate hex color of the background.
Prefer pops of color over large neutral fields.
Respond only with a hex color value:`;

export const parseAiColorResponse = (text?: string) => {
  const hex = text?.match(/#*([a-f0-9]{6})/i)?.[1];
  if (hex) {
    return convertHexToOklch(`#${hex}`);
  }
};

const getColorFromAIForImage = async (
  image: Buffer,
  isBatch?: boolean,
) =>
  parseAiColorResponse(await generateOpenAiImageQuery(
    `data:image/jpeg;base64,${image.toString('base64')}`,
    AI_COLOR_QUERY,
    isBatch,
  ));

export const getColorFromAI = async (
  url: string,
  isBatch?: boolean,
) =>
  getColorFromAIForImage(await getImageForColorAnalysis(url), isBatch);

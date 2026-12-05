/* eslint-disable @stylistic/quotes */
import {
  sql,
  query,
  Primitive,
} from '@/platforms/postgres';
import {
  convertArrayToPostgresString,
  parameterizeForDb,
} from '@/db';
import {
  PhotoDb,
  PhotoDbInsert,
  translatePhotoId,
  parsePhotoFromDb,
  Photo,
  PhotoDateRangePostgres,
} from '@/photo';
import { Cameras, createCameraKey } from '@/camera';
import { Tags } from '@/tag';
import { Films } from '@/film';
import {
  AI_TEXT_AUTO_GENERATED_FIELDS,
  AI_CONTENT_GENERATION_ENABLED,
  COLOR_SORT_ENABLED,
} from '@/app/config';
import {
  PhotoQueryOptions,
  getOrderByFromOptions,
  getLimitAndOffsetFromOptions,
  getWheresFromOptions,
  getJoinsFromOptions,
} from '../db';
import { FocalLengths } from '@/focal';
import { Lenses, createLensKey } from '@/lens';
import {
  UPDATE_QUERY_LIMIT,
  OUTDATED_UPDATE_AT_THRESHOLD,
} from '@/photo/update';
import { Recipes } from '@/recipe';
import { isRecipeHashKey, RECIPE_HASH_KEY_PATTERN_DB } from '@/recipe/key';
import {
  OM_CAMERA_MAKES,
  OM_RECIPE_VERSION,
} from '@/platforms/om-system/recipe';
import {
  getFujifilmRecipe,
  getOmRecipe,
  parseRecipeData,
} from '@/recipe/serialization';
import { Years } from '@/year';
import { PhotoColorData } from '@/photo/color/client';
import { safelyQuery } from '@/db/query';

type PhotoDbRowWithQueryIndex = PhotoDb & { query_index: number };

export const createPhotosTable = () =>
  sql`
    CREATE TABLE IF NOT EXISTS photos (
      id VARCHAR(8) PRIMARY KEY,
      url VARCHAR(255) NOT NULL,
      extension VARCHAR(255) NOT NULL,
      width INTEGER,
      height INTEGER,
      aspect_ratio REAL DEFAULT 1.5,
      blur_data TEXT,
      title VARCHAR(255),
      caption TEXT,
      semantic_description TEXT,
      tags VARCHAR(255)[],
      make VARCHAR(255),
      model VARCHAR(255),
      focal_length SMALLINT,
      focal_length_in_35mm_format SMALLINT,
      digital_zoom_ratio DOUBLE PRECISION,
      lens_make VARCHAR(255),
      lens_model VARCHAR(255),
      f_number REAL,
      iso INTEGER,
      exposure_time DOUBLE PRECISION,
      exposure_compensation REAL,
      location_name VARCHAR(255),
      location JSONB,
      latitude DOUBLE PRECISION,
      longitude DOUBLE PRECISION,
      film VARCHAR(255),
      recipe_title VARCHAR(255),
      recipe_data JSONB,
      color_data JSONB,
      color_sort SMALLINT,
      priority_order REAL,
      taken_at TIMESTAMP WITH TIME ZONE NOT NULL,
      taken_at_naive VARCHAR(255) NOT NULL,
      exclude_from_feeds BOOLEAN DEFAULT FALSE,
      hidden BOOLEAN DEFAULT FALSE,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `;

// Must provide id as 8-character nanoid
export const insertPhoto = (photo: PhotoDbInsert) =>
  safelyQuery(() => sql`
    INSERT INTO photos (
      id,
      url,
      extension,
      width,
      height,
      aspect_ratio,
      blur_data,
      title,
      caption,
      semantic_description,
      tags,
      make,
      model,
      focal_length,
      focal_length_in_35mm_format,
      digital_zoom_ratio,
      lens_make,
      lens_model,
      f_number,
      iso,
      exposure_time,
      exposure_compensation,
      location_name,
      location,
      latitude,
      longitude,
      film,
      recipe_title,
      recipe_data,
      color_data,
      color_sort,
      priority_order,
      exclude_from_feeds,
      hidden,
      taken_at,
      taken_at_naive
    ) VALUES (
      ${photo.id},
      ${photo.url},
      ${photo.extension},
      ${photo.width},
      ${photo.height},
      ${photo.aspectRatio},
      ${photo.blurData},
      ${photo.title},
      ${photo.caption},
      ${photo.semanticDescription},
      ${convertArrayToPostgresString(photo.tags)},
      ${photo.make},
      ${photo.model},
      ${photo.focalLength},
      ${photo.focalLengthIn35MmFormat},
      ${photo.digitalZoomRatio},
      ${photo.lensMake},
      ${photo.lensModel},
      ${photo.fNumber},
      ${photo.iso},
      ${photo.exposureTime},
      ${photo.exposureCompensation},
      ${photo.locationName},
      ${photo.location
        ? JSON.stringify(photo.location)
        : null},
      ${photo.latitude},
      ${photo.longitude},
      ${photo.film},
      ${photo.recipeTitle},
      ${photo.recipeData},
      ${photo.colorData},
      ${photo.colorSort},
      ${photo.priorityOrder},
      ${photo.excludeFromFeeds},
      ${photo.hidden},
      ${photo.takenAt},
      ${photo.takenAtNaive}
    )
  `, 'insertPhoto');

export const updatePhoto = (photo: PhotoDbInsert) =>
  safelyQuery(() => sql`
    UPDATE photos SET
      url=${photo.url},
      extension=${photo.extension},
      width=${photo.width},
      height=${photo.height},
      aspect_ratio=${photo.aspectRatio},
      blur_data=${photo.blurData},
      title=${photo.title},
      caption=${photo.caption},
      semantic_description=${photo.semanticDescription},
      tags=${convertArrayToPostgresString(photo.tags)},
      make=${photo.make},
      model=${photo.model},
      focal_length=${photo.focalLength},
      focal_length_in_35mm_format=${photo.focalLengthIn35MmFormat},
      digital_zoom_ratio=${photo.digitalZoomRatio},
      lens_make=${photo.lensMake},
      lens_model=${photo.lensModel},
      f_number=${photo.fNumber},
      iso=${photo.iso},
      exposure_time=${photo.exposureTime},
      exposure_compensation=${photo.exposureCompensation},
      location_name=${photo.locationName},
      location=${photo.location
        ? JSON.stringify(photo.location)
        : null},
      latitude=${photo.latitude},
      longitude=${photo.longitude},
      film=${photo.film},
      recipe_title=${photo.recipeTitle},
      recipe_data=${photo.recipeData},
      color_data=${photo.colorData},
      color_sort=${photo.colorSort},
      priority_order=${photo.priorityOrder || null},
      exclude_from_feeds=${photo.excludeFromFeeds},
      hidden=${photo.hidden},
      taken_at=${photo.takenAt},
      taken_at_naive=${photo.takenAtNaive},
      updated_at=${(new Date()).toISOString()}
    WHERE id=${photo.id}
  `, 'updatePhoto');

export const updatePhotoTitleCaption = (
  photoIds: string[],
  titles: (string | null)[],
  captions: (string | null)[],
) => {
  if (photoIds.length === 0) {
    return Promise.resolve();
  }

  const values: (string | null)[] = [];
  const valueRows = photoIds.map((id, index) => {
    const base = index * 3;
    values.push(id, titles[index] ?? null, captions[index] ?? null);
    return `($${base + 1}::text, $${base + 2}::text, $${base + 3}::text)`;
  });
  values.push((new Date()).toISOString());

  return safelyQuery(() => query(`
    UPDATE photos AS p SET
      title = v.title,
      caption = v.caption,
      updated_at = $${values.length}
    FROM (VALUES ${valueRows.join(', ')}) AS v(id, title, caption)
    WHERE p.id = v.id
  `, values), 'updatePhotoTitleCaption');
};

export const deletePhotoTagGlobally = (tag: string) =>
  safelyQuery(() => sql`
    UPDATE photos
    SET tags=ARRAY_REMOVE(tags, ${tag})
    WHERE ${tag}=ANY(tags)
  `, 'deletePhotoTagGlobally');

export const renamePhotoTagGlobally = (tag: string, updatedTag: string) =>
  safelyQuery(() => sql`
    UPDATE photos
    SET tags=ARRAY_REPLACE(tags, ${tag}, ${updatedTag})
    WHERE ${tag}=ANY(tags)
  `, 'renamePhotoTagGlobally');

export const setPhotoVisibilityForIds = (
  photoIds: string[],
  hidden: boolean,
  excludeFromFeeds: boolean,
) =>
  safelyQuery(() => query(`
    UPDATE photos SET
      hidden = $1,
      exclude_from_feeds = $2,
      updated_at = $3
    WHERE id = ANY($4)
  `, [
    hidden,
    excludeFromFeeds,
    (new Date()).toISOString(),
    convertArrayToPostgresString(photoIds),
  ]), 'setPhotoVisibilityForIds');

export const addTagsToPhotos = (tags: string[], photoIds: string[]) =>
  safelyQuery(() => query(`
    UPDATE photos 
    SET tags = (
      SELECT array_agg(DISTINCT elem)
      FROM unnest(
        array_cat(tags, $1)
      ) AS elem
    )
    WHERE id = ANY($2)
  `, [
    convertArrayToPostgresString(tags),
    convertArrayToPostgresString(photoIds),
  ]), 'addTagsToPhotos');

export const getPhotoRecipeFieldsForTitle = (recipe: string) =>
  safelyQuery(() => sql<{
    id: string
    recipe_data: object | null
  }>`
    SELECT id, recipe_data FROM photos
    WHERE recipe_title=${recipe}
  `.then(({ rows }) => rows), 'getPhotoRecipeFieldsForTitle');

export const updateRecipeTitleForPhoto = (
  photoId: string,
  recipeTitle?: string,
) =>
  safelyQuery(() => sql`
    UPDATE photos
    SET recipe_title=${recipeTitle ?? null}
    WHERE id=${photoId}
  `, 'updateRecipeTitleForPhoto');

export const renamePhotoRecipeGlobally = (
  recipe: string,
  updatedRecipe: string,
) =>
  safelyQuery(() => sql`
    UPDATE photos
    SET recipe_title=${updatedRecipe}
    WHERE recipe_title=${recipe}
  `, 'renamePhotoRecipeGlobally');

export const deletePhoto = (id: string) =>
  safelyQuery(() => sql`
    DELETE FROM photos WHERE id=${id}
  `, 'deletePhoto');

export const getPhotosMostRecentUpdate = async () =>
  safelyQuery(() => sql`
    SELECT updated_at FROM photos ORDER BY updated_at DESC LIMIT 1
  `.then(({ rows }) => rows[0] ? rows[0].updated_at as Date : undefined)
  , 'getPhotosMostRecentUpdate');

export const getUniqueCameras = async (includeHidden?: boolean) =>
  safelyQuery(() => query(`
    SELECT
      MIN(make) AS make,
      MIN(model) AS model,
      COUNT(*) AS count,
      MAX(updated_at) AS last_modified
    FROM photos
    WHERE trim(make) <> ''
    AND trim(model) <> ''
    ${includeHidden ? '' : 'AND hidden IS NOT TRUE'}
    GROUP BY
      ${parameterizeForDb('make')},
      ${parameterizeForDb('model')}
    ORDER BY 1, 2
  `).then(({ rows }): Cameras => rows.map(({
    make, model, count, last_modified,
  }) => ({
    cameraKey: createCameraKey({ make, model }),
    camera: { make, model },
    count: parseInt(count, 10), 
    lastModified: last_modified as Date,
  })))
  , 'getUniqueCameras');

export const getUniqueLenses = async (includeHidden?: boolean) =>
  safelyQuery(() => query(`
    SELECT
      MIN(lens_make) AS lens_make,
      MIN(lens_model) AS lens_model,
      COUNT(*) AS count,
      MAX(updated_at) AS last_modified
    FROM photos
    WHERE trim(lens_model) <> ''
    ${includeHidden ? '' : 'AND hidden IS NOT TRUE'}
    GROUP BY
      ${parameterizeForDb('lens_make')},
      ${parameterizeForDb('lens_model')}
    ORDER BY 1, 2
  `).then(({ rows }): Lenses => rows
    .map(({ lens_make: make, lens_model: model, count, last_modified }) => ({
      lensKey: createLensKey({ make, model }),
      lens: { make, model },
      count: parseInt(count, 10), 
      lastModified: last_modified as Date,
    })))
  , 'getUniqueLenses');

export const getUniqueTags = async (includeHidden?: boolean) =>
  safelyQuery(() => query(`
    SELECT DISTINCT unnest(tags) as tag,
      COUNT(*),
      MAX(updated_at) as last_modified
    FROM photos
    ${includeHidden ? '' : 'WHERE hidden IS NOT TRUE'}
    GROUP BY tag
    ORDER BY tag ASC
  `).then(({ rows }): Tags => rows.map(({ tag, count, last_modified }) => ({
    tag,
    count: parseInt(count, 10),
    lastModified: last_modified as Date,
  })))
  , 'getUniqueTags');

export const getUniqueRecipes = async (includeHidden?: boolean) =>
  safelyQuery(() => query(`
    SELECT DISTINCT recipe_title,
      COUNT(*),
      MAX(updated_at) as last_modified
    FROM photos
    WHERE recipe_title IS NOT NULL
    AND recipe_title !~ $1
    ${includeHidden ? '' : 'AND hidden IS NOT TRUE'}
    GROUP BY recipe_title
    ORDER BY recipe_title ASC
  `, [RECIPE_HASH_KEY_PATTERN_DB]).then(({ rows }): Recipes => rows
    .map(({ recipe_title, count, last_modified }) => ({
      recipe: recipe_title,
      count: parseInt(count, 10),
      lastModified: last_modified as Date,
    })))
  , 'getUniqueRecipes');

export const getUniqueYears = async () =>
  safelyQuery(() => sql`
    SELECT
      DISTINCT EXTRACT(YEAR FROM taken_at) AS year,
      COUNT(*),
      MAX(updated_at) as last_modified
    FROM photos
    WHERE hidden IS NOT TRUE
    GROUP BY year
    ORDER BY year DESC
  `.then(({ rows }): Years => rows.map(({ year, count, last_modified }) => ({
      year,
      count: parseInt(count, 10),
      lastModified: last_modified as Date,
    }))), 'getUniqueYears');

// Preserve legacy JSONB strings as well as objects when matching recipes.
// The camera discriminator is metadata, not a Fujifilm setting.
const recipeDataForMatching = (data: string | object) => {
  const parsed = typeof data === 'string' ? JSON.parse(data) : data;
  return JSON.stringify(parsed && typeof parsed === 'object' &&
    !Array.isArray(parsed)
    ? Object.fromEntries(Object.entries(parsed)
      .filter(([key]) => key !== 'camera'))
    : parsed);
};

// OM recipes match on settings alone, Fujifilm recipes on settings + film
// (includes legacy check on pre-stringified JSON)
const recipeDataMatchClause = (
  data: string | object,
  film: string | undefined,
  values: Primitive[],
) => {
  const parsed = parseRecipeData(data);
  const omRecipe = getOmRecipe(parsed);
  if (omRecipe) {
    values.push(JSON.stringify(omRecipe));
    return `(
      recipe_data->>'camera' = 'om-system'
      AND recipe_data->'recipe' = $${values.length}::jsonb
    )`;
  }
  if (getFujifilmRecipe(parsed) && film) {
    values.push(recipeDataForMatching(data), film);
    return `(
      COALESCE(recipe_data->>'camera', 'fujifilm') = 'fujifilm'
      AND CASE WHEN jsonb_typeof(recipe_data) = 'object'
        THEN recipe_data - 'camera' ELSE recipe_data END
        = $${values.length - 1}::jsonb
      AND film = $${values.length}
    )`;
  }
};

// Most common custom (non-hash) title for matching recipe data
export const getCustomRecipeTitleForData = async (
  data: string | object,
  film?: string,
) => {
  const values: Primitive[] = [RECIPE_HASH_KEY_PATTERN_DB];
  const match = recipeDataMatchClause(data, film, values);
  return match
    ? safelyQuery(() => query(`
      SELECT recipe_title FROM photos
      WHERE hidden IS NOT TRUE
      AND recipe_title IS NOT NULL
      AND recipe_title !~ $1
      AND ${match}
      GROUP BY recipe_title
      ORDER BY COUNT(*) DESC, recipe_title ASC
      LIMIT 1
    `, values)
      .then(({ rows }) => rows[0]?.recipe_title as string | undefined)
    , 'getCustomRecipeTitleForData')
    : undefined;
};

export type RecipeRename = {
  photoId?: string
  previousTitle?: string
  title: string
  recipeData?: string
  film?: string
};

// Photos sharing the previous title, plus untitled/generated-title photos
// with matching data. Hash titles only apply to photos with matching data.
const recipeRenameWhere = ({
  photoId,
  previousTitle,
  title,
  recipeData,
  film,
}: RecipeRename, values: Primitive[]) => {
  values.push(photoId ?? '', title);
  const match = recipeData
    ? recipeDataMatchClause(recipeData, film, values)
    : undefined;
  const conditions: string[] = [];
  if (previousTitle && (match || !isRecipeHashKey(title))) {
    values.push(previousTitle);
    conditions.push(match && isRecipeHashKey(title)
      ? `(recipe_title = $${values.length} AND ${match})`
      : `recipe_title = $${values.length}`);
  }
  if (match) {
    values.push(RECIPE_HASH_KEY_PATTERN_DB);
    conditions.push(`(${match} AND (
      recipe_title IS NULL OR recipe_title ~ $${values.length}
    ))`);
  }
  return conditions.length > 0
    ? `id <> $1
      AND recipe_title IS DISTINCT FROM $2
      AND (${conditions.join(' OR ')})`
    : undefined;
};

export const getRecipeRenameCount = async (rename: RecipeRename) => {
  const values: Primitive[] = [];
  const where = recipeRenameWhere(rename, values);
  return where
    ? safelyQuery(() => query(
      `SELECT COUNT(*) FROM photos WHERE ${where}`,
      values,
    ).then(({ rows }) => parseInt(rows[0].count, 10))
    , 'getRecipeRenameCount')
    : 0;
};

export const renameRecipeForMatchingPhotos = async (rename: RecipeRename) => {
  const values: Primitive[] = [];
  const where = recipeRenameWhere(rename, values);
  if (where) {
    await safelyQuery(() => query(
      `UPDATE photos SET recipe_title = $2 WHERE ${where}`,
      values,
    ), 'renameRecipeForMatchingPhotos');
  }
};

export const getRecipeDataForTitle = async (title: string) =>
  safelyQuery(() => sql`
    SELECT recipe_data FROM photos
    WHERE hidden IS NOT TRUE
    AND recipe_title=${title}
    AND recipe_data IS NOT NULL
    AND recipe_data::text <> 'null'
    AND COALESCE(recipe_data->>'camera', 'fujifilm') = 'fujifilm'
    ORDER BY taken_at DESC
    LIMIT 1
  `
    .then(({ rows }) => rows[0]?.recipe_data
      ? JSON.stringify(rows[0].recipe_data)
      : undefined)
  , 'getRecipeDataForTitle');

export const getUniqueFilms = async () =>
  safelyQuery(() => sql`
    SELECT DISTINCT film,
      COUNT(*),
      MAX(updated_at) as last_modified
    FROM photos
    WHERE hidden IS NOT TRUE AND film IS NOT NULL
    GROUP BY film
    ORDER BY film ASC
  `.then(({ rows }): Films => rows
      .map(({ film, count, last_modified }) => ({
        film,
        count: parseInt(count, 10),
        lastModified: last_modified as Date,
      })))
  , 'getUniqueFilms');

export const getUniqueFocalLengths = async () =>
  safelyQuery(() => sql`
    SELECT DISTINCT focal_length,
      COUNT(*),
      MAX(updated_at) as last_modified
    FROM photos
    WHERE hidden IS NOT TRUE
    AND focal_length IS NOT NULL
    AND focal_length > 0
    GROUP BY focal_length
    ORDER BY focal_length ASC
  `.then(({ rows }): FocalLengths => rows
      .map(({ focal_length, count, last_modified }) => ({
        focal: parseInt(focal_length, 10),
        count: parseInt(count, 10),
        lastModified: last_modified as Date,
      })))
  , 'getUniqueFocalLengths');

const _getPhotos = async (
  options: PhotoQueryOptions = {},
  fields = ['*'], {
    shouldParse = true,
    includeOrderBy = true,
  }: {
    shouldParse?: boolean,
    includeOrderBy?: boolean,
  } = {},
) => {
  const sql = [
    `SELECT ${fields.map(field => `p.${field}`).join(', ')} FROM photos p`,
  ];

  const values = [] as (string | number)[];

  const joins = getJoinsFromOptions(options);

  if (joins) { sql.push(joins); }

  const {
    wheres,
    wheresValues,
    lastValuesIndex,
  } = getWheresFromOptions(options);
  
  if (wheres) {
    sql.push(wheres);
    values.push(...wheresValues);
  }

  if (includeOrderBy) {
    sql.push(getOrderByFromOptions(options));
  }

  const {
    limitAndOffset,
    limitAndOffsetValues,
  } = getLimitAndOffsetFromOptions(options, lastValuesIndex);

  // LIMIT + OFFSET
  sql.push(limitAndOffset);
  values.push(...limitAndOffsetValues);

  return query(sql.join(' '), values)
    .then(({ rows, rowCount }) => ({
      // Only parse results if there's at least one photo
      photos: shouldParse ? rows.map(parsePhotoFromDb) : rows,
      // Prefer explicit count before falling back to row count
      count: rows[0]?.count !== undefined
        ? parseInt(rows[0]?.count ?? '0', 10)
        : rowCount ?? 0,
    }));
};

export const getPhotos = async (options: PhotoQueryOptions = {}) =>
  safelyQuery(
    async () => _getPhotos(options).then(({ photos }) => photos),
    'getPhotos',
    // Seemingly necessary to pass `options` for expected cache behavior
    options,
  );

const PHOTO_QUERY_BATCH_SIZE = 1000;

// Fetch photos for many queries at once, returning one array per query.
// Each query is a parenthesized subquery so that its own ORDER BY and
// LIMIT stay scoped to that query instead of leaking across the union.
// Replaces a fan-out of one round trip per query, which exceeds the
// platform request timeout when a page issues hundreds of queries
export const getPhotosForQueries = async (
  queries: PhotoQueryOptions[],
) => safelyQuery(
  async () => {
    if (queries.length === 0) { return []; }

    const results = queries.map(() => [] as Photo[]);

    for (
      let batchStart = 0;
      batchStart < queries.length;
      batchStart += PHOTO_QUERY_BATCH_SIZE
    ) {
      const batch = queries.slice(
        batchStart,
        batchStart + PHOTO_QUERY_BATCH_SIZE,
      );
      const values = [] as Primitive[];

      const subqueries = batch.map((options, index) => {
        const queryIndex = batchStart + index;
        const {
          wheres,
          wheresValues,
          lastValuesIndex,
        } = getWheresFromOptions(options, values.length + 1);
        values.push(...wheresValues);

        const {
          limitAndOffset,
          limitAndOffsetValues,
        } = getLimitAndOffsetFromOptions(options, lastValuesIndex);
        values.push(...limitAndOffsetValues);

        return [
          `(SELECT p.*, ${queryIndex} AS query_index FROM photos p`,
          getJoinsFromOptions(options),
          wheres,
          getOrderByFromOptions(options),
          limitAndOffset,
          ')',
        ].filter(Boolean).join(' ');
      });

      const { rows } = await query<PhotoDbRowWithQueryIndex>(
        subqueries.join(' UNION ALL '),
        values,
      );

      rows.forEach(({ query_index, ...row }) => {
        // index 0 is falsy, so check for list membership
        if (results[query_index]) {
          results[query_index].push(parsePhotoFromDb(row));
        }
      });
    }

    return results;
  },
  'getPhotosForQueries',
  { queryCount: queries.length },
);

export const getPhotoIds = async (options: PhotoQueryOptions = {}) =>
  safelyQuery(
    async () => _getPhotos(options, ['id'], { shouldParse: false })
      .then(({ photos }) => photos.map(photo => photo.id as string)),
    'getPhotoIds',
    // Seemingly necessary to pass `options` for expected cache behavior
    options,
  );

export const getPhotoUrls = async (options: PhotoQueryOptions = {}) =>
  safelyQuery(
    async () => _getPhotos(
      options,
      ['id', 'title', 'url', 'hidden'],
      { shouldParse: false },
    )
      .then(({ photos }) =>
        photos as {
          id: string,
          title: string,
          url: string,
          hidden?: boolean,
        }[]),
    'getPhotoUrls',
    // Seemingly necessary to pass `options` for expected cache behavior
    options,
  );

export const getPhotoCount = async (options: PhotoQueryOptions = {}) =>
  safelyQuery(
    async () => _getPhotos(
      options,
      ['COUNT'],
      { shouldParse: false, includeOrderBy: false },
    )
      .then(({ count }) => count),
    'getPhotoCount',
    // Seemingly necessary to pass `options` for expected cache behavior
    options,
  );

export const getPhotosNearId = async (
  photoId: string,
  options: PhotoQueryOptions,
) =>
  safelyQuery(async () => {
    const { limit } = options;

    const joins = getJoinsFromOptions(options);

    const {
      wheres,
      wheresValues,
      lastValuesIndex,
    } = getWheresFromOptions(options);

    let valuesIndex = lastValuesIndex;

    return query(
      `
        WITH twi AS (
          SELECT p.*, row_number()
          OVER (${getOrderByFromOptions(options)}) as row_number
          FROM photos p
          ${joins ? `${joins}` : ''}
          ${wheres}
        ),
        current AS (SELECT row_number FROM twi WHERE id = $${valuesIndex++})
        SELECT twi.*
        FROM twi, current
        WHERE twi.row_number >= current.row_number - 1
        LIMIT $${valuesIndex++}
      `,
      [...wheresValues, photoId, limit],
    )
      .then(({ rows }) => {
        const photo = rows.find(({ id }) => id === photoId);
        const indexNumber = photo ? parseInt(photo.row_number) : undefined;
        return {
          photos: rows.map(parsePhotoFromDb),
          indexNumber,
        };
      });
  }, `getPhotosNearId: ${photoId}`);  

export const getPhotosMeta = (options: PhotoQueryOptions = {}) =>
  safelyQuery(async () => {
    let sql = `
      SELECT COUNT(*),
      MIN(p.taken_at_naive) as start, MAX(p.taken_at_naive) as end,
      MIN(p.created_at) as start_created_at, MAX(p.created_at) as end_created_at
      FROM photos p
    `;
    const joins = getJoinsFromOptions(options);
    if (joins) { sql += ` ${joins}`; }
    const { wheres, wheresValues } = getWheresFromOptions(options);
    if (wheres) { sql += ` ${wheres}`; }
    return query(sql, wheresValues)
      .then(({ rows }) => ({
        count: parseInt(rows[0].count, 10),
        ...rows[0]?.start && rows[0]?.end
          ? { dateRange: {
            start: rows[0].start as string,
            end: rows[0].end as string,
          } as PhotoDateRangePostgres }
          : undefined,
        // Used to calculate upload time for 'recents'
        ...rows[0]?.start_created_at && rows[0]?.end_created_at
          ? { dateRangeCreatedAt: {
            start: rows[0].start_created_at as string,
            end: rows[0].end_created_at as string,
          } as PhotoDateRangePostgres }
          : undefined,
      }));
  }, 'getPhotosMeta');

export const getAllPublicPhotoIds = async ({ limit }: { limit?: number }) =>
  safelyQuery(() => (limit
    ? sql`SELECT id FROM photos WHERE hidden IS NOT TRUE LIMIT ${limit}`
    : sql`SELECT id FROM photos WHERE hidden IS NOT TRUE`)
    .then(({ rows }) => rows.map(({ id }) => id as string))
  , 'getPublicPhotoIds');

export const getAllPhotoIdsWithUpdatedAt = async () =>
  safelyQuery(() =>
    sql`SELECT id, updated_at FROM photos WHERE hidden IS NOT TRUE`
      .then(({ rows }) => rows.map(({ id, updated_at }) =>
        ({ id: id as string, updatedAt: updated_at as Date })))
  , 'getPhotoIdsAndUpdatedAt');

export const getPhoto = async (
  id: string,
  includeHidden?: boolean,
): Promise<Photo | undefined> =>
  safelyQuery(async () => {
    // Check for photo id forwarding and convert short ids to uuids
    const photoId = translatePhotoId(id);
    return (includeHidden
      ? sql<PhotoDb>`SELECT * FROM photos WHERE id=${photoId} LIMIT 1`
      // eslint-disable-next-line @stylistic/max-len
      : sql<PhotoDb>`SELECT * FROM photos WHERE id=${photoId} AND hidden IS NOT TRUE LIMIT 1`)
      .then(({ rows }) => rows.map(parsePhotoFromDb))
      .then(photos => photos.length > 0 ? photos[0] : undefined);
  }, 'getPhoto');

// Update queries

const outdatedWhereClauses = [
  `updated_at < $1`,
];

const outdatedWhereValues = [
  OUTDATED_UPDATE_AT_THRESHOLD.toISOString(),
];

const needsAiTextWhereClauses =
  AI_CONTENT_GENERATION_ENABLED
    ? AI_TEXT_AUTO_GENERATED_FIELDS
      .map(field => {
        switch (field) {
          case 'title': return `(title <> '') IS NOT TRUE`;
          case 'caption': return `(caption <> '') IS NOT TRUE`;
          case 'tags': return `(tags IS NULL OR array_length(tags, 1) = 0)`;
          case 'semantic': return `(semantic_description <> '') IS NOT TRUE`;
        }
      })
    : [];

const needsColorDataWhereClauses =
  AI_CONTENT_GENERATION_ENABLED || COLOR_SORT_ENABLED
    ? [`(
    color_data IS NULL OR
    color_sort IS NULL
  )`]
    : [];

// Mirrors isPhotoMissingOmRecipe
const needsOmRecipeWhereClauses = [`(
  LOWER(TRIM(make)) IN (${OM_CAMERA_MAKES
    .map(make => `'${make.replaceAll('\'', '\'\'')}'`).join(', ')})
  AND CASE WHEN recipe_data->>'camera' = 'om-system'
    THEN COALESCE(recipe_data->>'checkedVersion', '0')
      <> '${OM_RECIPE_VERSION}'
    ELSE TRUE END
)`];

const needsSyncWhereStatement =
  `WHERE ${[
    ...outdatedWhereClauses,
    ...needsAiTextWhereClauses,
    ...needsColorDataWhereClauses,
    ...needsOmRecipeWhereClauses,
  ].join(' OR ')}`;

export const getPhotosInNeedOfUpdate = () =>
  safelyQuery(
    () => query(`
      SELECT * FROM photos
      ${needsSyncWhereStatement}
      ORDER BY created_at DESC
      LIMIT ${UPDATE_QUERY_LIMIT}
    `,
    outdatedWhereValues,
    )
      .then(({ rows }) => rows.map(parsePhotoFromDb)),
    'getPhotosInNeedOfUpdate',
  );

export const getPhotosInNeedOfUpdateCount = () =>
  safelyQuery(
    () => query(`
      SELECT COUNT(*) FROM photos
      ${needsSyncWhereStatement}
    `,
    outdatedWhereValues,
    )
      .then(({ rows }) => parseInt(rows[0].count, 10)),
    'getPhotosInNeedOfUpdateCount',
  );

// Backfills and experimentation

export const getColorDataForPhotos = () =>
  safelyQuery(() => sql<{
    id: string,
    url: string,
    color_data?: PhotoColorData,
  }>`
    SELECT id, url, color_data FROM photos
    LIMIT ${UPDATE_QUERY_LIMIT}
  `.then(({ rows }) => rows.map(({ id, url, color_data }) =>
        ({ id, url, colorData: color_data })))
  , 'getColorDataForPhotos');

export const updateColorDataForPhoto = (
  photoId: string,
  colorData: string,
  colorSort: number,
) =>
  safelyQuery(
    () => sql`
      UPDATE photos SET
      color_data=${colorData},
      color_sort=${colorSort}
      WHERE id=${photoId}
    `,
    'updateColorDataForPhoto',
  );

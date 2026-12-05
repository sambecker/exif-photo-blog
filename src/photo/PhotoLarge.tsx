'use client';

import {
  Photo,
  altTextForPhoto,
  doesPhotoNeedBlurCompatibility,
  shouldShowCameraDataForPhoto,
  shouldShowExifDataForPhoto,
  shouldShowFilmDataForPhoto,
  shouldShowLensDataForPhoto,
  shouldShowRecipeDataForPhoto,
} from '.';
import AppGrid from '@/components/AppGrid';
import ImageLarge from '@/components/image/ImageLarge';
import { clsx } from 'clsx/lite';
import Link from 'next/link';
import { pathForFocalLength, pathForPhoto } from '@/app/path';
import PhotoTags from '@/tag/PhotoTags';
import ShareButton from '@/share/ShareButton';
import DownloadButton from '@/components/DownloadButton';
import PhotoCamera from '../camera/PhotoCamera';
import { Camera, cameraFromPhoto } from '@/camera';
import PhotoFilm from '@/film/PhotoFilm';
import { sortTagsArray } from '@/tag';
import DivDebugBaselineGrid from '@/components/DivDebugBaselineGrid';
import PhotoLink from './PhotoLink';
import {
  SHOULD_PREFETCH_ALL_LINKS,
  ALLOW_PUBLIC_DOWNLOADS,
  SHOW_TAKEN_AT_TIME,
  MATTE_COLOR,
  MATTE_COLOR_DARK,
  ALWAYS_SHOW_EXPOSURE_COMP,
  UPPERCASE_TITLES,
  PHOTO_TITLE_SERIF,
  PHOTO_COLOR_BAR,
  GEO_PRIVACY_ENABLED,
} from '@/app/config';
import AdminPhotoMenu from '@/admin/AdminPhotoMenu';
import { RevalidatePhoto } from './InfinitePhotoScroll';
import { useCallback, useMemo, useRef } from 'react';
import useVisibility from '@/utility/useVisibility';
import PhotoDate from './PhotoDate';
import { useAppState } from '@/app/AppState';
import { LuExpand } from 'react-icons/lu';
import LoaderButton from '@/components/primitives/LoaderButton';
import Tooltip from '@/components/Tooltip';
import ZoomControls, { ZoomControlsRef }
  from '@/components/image/zoom/ZoomControls';
import { AnimatePresence } from 'framer-motion';
import useRecipeOverlay from '../recipe/useRecipeOverlay';
import PhotoRecipeOverlay from '@/recipe/PhotoRecipeOverlay';
import PhotoRecipe from '@/recipe/PhotoRecipe';
import PhotoLens from '@/lens/PhotoLens';
import { Lens, lensFromPhoto } from '@/lens';
import MaskedScroll from '@/components/MaskedScroll';
import { useAppText } from '@/i18n/state/client';
import { Album } from '@/album';
import AdminPhotoStorageCheck from '@/admin/storage/AdminPhotoStorageCheck';
import { useEditTitlesState } from '@/admin/edit-titles/EditTitlesState';
import { DATA_KEY_PHOTO_LARGE } from '@/admin/edit-titles/EditTitlesProvider';
import FieldsetWithStatus from '@/components/FieldsetWithStatus';
import PlaceEntity from '@/place/PlaceEntity';
import PhotoOmRecipe from '@/platforms/om-system/PhotoOmRecipe';
import OmRecipeOverlay from '@/platforms/om-system/OmRecipeOverlay';
import useMediaQuery from '@/utility/useMediaQuery';
import { getFujifilmRecipe, getOmRecipe } from '@/recipe/serialization';
import PhotoColorBar from './color/PhotoColorBar';

export default function PhotoLarge({
  photo,
  className,
  album,
  primaryTag,
  priority,
  prefetch = SHOULD_PREFETCH_ALL_LINKS,
  prefetchRelatedLinks = SHOULD_PREFETCH_ALL_LINKS,
  query,
  recent,
  year,
  revalidatePhoto,
  showTitle = true,
  showTitleAsH1,
  showCamera = true,
  showLens = true,
  showFilm = true,
  showRecipe = true,
  showZoomControls: _showZoomControls = true,
  shouldZoomOnFKeydown = true,
  shouldShare = true,
  shouldShareQuery,
  shouldShareRecents,
  shouldShareYear,
  shouldShareCamera,
  shouldShareLens,
  shouldShareAlbum,
  shouldShareTag,
  shouldShareFilm,
  shouldShareRecipe,
  shouldShareFocalLength,
  includeFavoriteInAdminMenu,
  onVisible,
  showAdminKeyCommands,
  showStorageCheck,
}: {
  photo: Photo
  className?: string
  album?: Album
  primaryTag?: string
  priority?: boolean
  prefetch?: boolean
  prefetchRelatedLinks?: boolean
  query?: string
  recent?: boolean
  year?: string
  camera?: Camera
  lens?: Lens
  recipe?: string
  film?: string
  focal?: number
  revalidatePhoto?: RevalidatePhoto
  showTitle?: boolean
  showTitleAsH1?: boolean
  showCamera?: boolean
  showLens?: boolean
  showFilm?: boolean
  showRecipe?: boolean
  showZoomControls?: boolean
  shouldZoomOnFKeydown?: boolean
  shouldShare?: boolean
  shouldShareQuery?: boolean
  shouldShareRecents?: boolean
  shouldShareYear?: boolean
  shouldShareCamera?: boolean
  shouldShareLens?: boolean
  shouldShareAlbum?: boolean
  shouldShareTag?: boolean
  shouldShareFilm?: boolean
  shouldShareRecipe?: boolean
  shouldShareFocalLength?: boolean
  includeFavoriteInAdminMenu?: boolean
  onVisible?: () => void
  showAdminKeyCommands?: boolean
  showStorageCheck?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null);
  const refZoomControls = useRef<ZoomControlsRef>(null);
  const refPhotoRecipe = useRef<HTMLDivElement>(null);
  const refPhotoFilm = useRef<HTMLDivElement>(null);

  const {
    areZoomControlsShown,
    arePhotosMatted,
    shouldDebugRecipeOverlays,
    isUserSignedIn,
  } = useAppState();

  const {
    isEditingTitles,
    getPhotoEdit,
    setPhotoEdit,
    isPerformingUpdate,
  } = useEditTitlesState();

  const appText = useAppText();

  const photoEditOriginal = useMemo(() => ({
    title: photo.title ?? '',
    caption: photo.caption ?? '',
  }), [photo.title, photo.caption]);

  const photoEdit = isEditingTitles
    ? getPhotoEdit?.(photo.id, photoEditOriginal) ?? photoEditOriginal
    : photoEditOriginal;

  const showZoomControls = _showZoomControls && areZoomControlsShown;
  const selectZoomImageElement = useCallback(
    (container: HTMLElement | null) => Array
      .from(container?.getElementsByTagName('img') ?? [])
      // Ignore fallback blur images
      .filter((img) => !img.src.startsWith('data:image'))[0]
    , []);

  const refRecipe = useRef<HTMLDivElement>(null);
  const refTriggers = useMemo(() => [
    refPhotoRecipe,
    refPhotoFilm,
  ], []);
  const {
    isShowingRecipeOverlay,
    toggleRecipeOverlay,
    hideRecipeOverlay,
  } = useRecipeOverlay({
    ref: refRecipe,
    refTriggers,
  });
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const omRecipe = getOmRecipe(photo.recipeData);
  const fujifilmRecipe = getFujifilmRecipe(photo.recipeData);
  const showInlineRecipeOverlay =
    (isShowingRecipeOverlay || shouldDebugRecipeOverlays) &&
    (!omRecipe || isDesktop);

  const tags = sortTagsArray(photo.tags, primaryTag);

  const camera = cameraFromPhoto(photo);
  const lens = lensFromPhoto(photo);
  const { recipeTitle } = photo;

  const showExifContent = shouldShowExifDataForPhoto(photo);

  const showCameraContent = showCamera && shouldShowCameraDataForPhoto(photo);
  const showLensContent = showLens && shouldShowLensDataForPhoto(photo);
  const showTagsContent = tags.length > 0;
  const showRecipeContent = showRecipe && shouldShowRecipeDataForPhoto(photo);
  const showFilmContent = showFilm && shouldShowFilmDataForPhoto(photo);
  const showPlaceContent =
    Boolean(photo.location) &&
    !GEO_PRIVACY_ENABLED;

  useVisibility({ ref, onVisible });

  const hasTitle =
    showTitle &&
    Boolean(photo.title);

  const hasTitleContent =
    isEditingTitles ||
    hasTitle ||
    Boolean(photo.caption);

  const hasMetaContent =
    showCameraContent ||
    showLensContent ||
    showTagsContent ||
    showRecipeContent ||
    showFilmContent ||
    showPlaceContent ||
    showExifContent;

  const hasNonDateContent =
    hasTitleContent ||
    hasMetaContent;

  const renderPhotoLink =
    <PhotoLink
      photo={photo}
      className={clsx(
        PHOTO_TITLE_SERIF
          ? clsx(
            'font-serif',
            'text-[1.25rem] sm:text-[1.5rem] leading-tight',
            // Keep serif/sans text in phase
            'inline-flex mb-[12.75px] sm:mb-[8px] grow',
          )
          : 'font-bold grow',
        UPPERCASE_TITLES && 'uppercase',
      )}
      prefetch={prefetch}
    />;

  // Restrict width for landscape photos
  // (portrait photos are always height restricted)
  const matteContentWidthForAspectRatio =
    photo.aspectRatio > 3 / 2 + 0.1
      ? 'w-[90%]'
      : photo.aspectRatio >= 1
        ? 'w-[80%]'
        : undefined;

  const renderLargePhoto =
    <div className={clsx(
      'relative',
      arePhotosMatted && 'flex items-center justify-center',
      // Always specify height to ensure fallback doesn't collapse
      arePhotosMatted && 'h-[90%]',
      arePhotosMatted && matteContentWidthForAspectRatio,
    )}>
      <ZoomControls
        ref={refZoomControls}
        selectImageElement={selectZoomImageElement}
        {...{ isEnabled: showZoomControls, shouldZoomOnFKeydown }}
      >
        <ImageLarge
          className={clsx(arePhotosMatted && 'h-full')}
          classNameImage={clsx(arePhotosMatted &&
            'object-contain w-full h-full')}
          alt={altTextForPhoto(photo)}
          src={photo.url}
          aspectRatio={photo.aspectRatio}
          blurDataURL={photo.blurData}
          blurCompatibilityMode={doesPhotoNeedBlurCompatibility(photo)}
          loading={priority ? 'eager' : undefined}
        />
      </ZoomControls>
      <div className={clsx(
        'absolute inset-0',
        'flex items-center justify-center',
        // Allow clicks to pass through to zoom controls
        // when not showing recipe overlay
        !showInlineRecipeOverlay &&
          'pointer-events-none',
      )}>
        <AnimatePresence>
          {showInlineRecipeOverlay &&
            fujifilmRecipe &&
            photo.film &&
              <PhotoRecipeOverlay
                ref={refRecipe}
                title={recipeTitle}
                data={fujifilmRecipe}
                film={photo.film}
                iso={photo.isoFormatted}
                exposure={photo.exposureCompensationFormatted}
                onClose={hideRecipeOverlay}
              />}
          {showInlineRecipeOverlay &&
            omRecipe && recipeTitle && <OmRecipeOverlay
            ref={refRecipe}
            recipe={omRecipe}
            recipeKey={recipeTitle}
            onClose={hideRecipeOverlay}
          />}
        </AnimatePresence>
      </div>
    </div>;

  const renderAdminMenu =
    <AdminPhotoMenu {...{
      photo,
      revalidatePhoto,
      includeFavorite: includeFavoriteInAdminMenu,
      showKeyCommands: showAdminKeyCommands,
    }} />;

  const largePhotoContainerClassName = clsx(
    arePhotosMatted && 'flex items-center justify-center aspect-3/2',
    // Matte theme colors defined in root layout
    arePhotosMatted && (MATTE_COLOR
      ? 'bg-(--matte-bg)'
      : 'bg-gray-100'),
    arePhotosMatted && (MATTE_COLOR_DARK
      ? 'dark:bg-(--matte-bg-dark)'
      // Only specify dark background when MATTE_COLOR is not configured
      : !MATTE_COLOR && 'dark:bg-gray-700/30'),
  );

  return (
    <AppGrid
      containerRef={ref}
      className={className}
      {...{ [DATA_KEY_PHOTO_LARGE]: true }}
      contentMain={showZoomControls
        ? <div className={largePhotoContainerClassName}>
          {renderLargePhoto}
        </div>
        : <Link
          href={pathForPhoto({ photo })}
          className={largePhotoContainerClassName}
          prefetch={prefetch}
        >
          {renderLargePhoto}
        </Link>}
      classNameSide="relative"
      sideHiddenOnMobile={false}
      contentSide={
        <div className="3xl:absolute inset-0 -mt-1">
          <MaskedScroll className="sticky top-4 self-start">
            <DivDebugBaselineGrid className={clsx(
              // 2-col when stacked below photo; 1-col in 3xl+ sidebar
              'grid grid-cols-2 3xl:grid-cols-1',
              'gap-x-0.5 sm:gap-x-1 gap-y-baseline',
              'mb-6 3xl:mb-4',
            )}>
              {/* Meta */}
              <div className="pr-3 3xl:pr-0">
                {!isEditingTitles &&
                  <div className="float-end hidden 3xl:block">
                    {renderAdminMenu}
                  </div>}
                {isEditingTitles
                  ? <div className={clsx(
                    'space-y-2 mb-2',
                    // Keep text large for iOS forms
                    '3xl:[&_input]:text-sm',
                  )}>
                    <FieldsetWithStatus
                      id={`edit-title-${photo.id}`}
                      label="Title"
                      value={photoEdit.title}
                      onChange={title => setPhotoEdit?.(
                        photo.id,
                        { title },
                        photoEditOriginal,
                      )}
                      placeholder="Title"
                      readOnly={isPerformingUpdate}
                      className={clsx(
                        '[&_input]:font-bold',
                        '[&_input]:outline-2',
                      )}
                      hideLabel
                    />
                    <FieldsetWithStatus
                      id={`edit-caption-${photo.id}`}
                      label="Caption"
                      value={photoEdit.caption}
                      onChange={caption => setPhotoEdit?.(
                        photo.id,
                        { caption },
                        photoEditOriginal,
                      )}
                      placeholder="Caption"
                      readOnly={isPerformingUpdate}
                      className="[&_input]:outline-2"
                      hideLabel
                    />
                  </div>
                  : hasTitle && (showTitleAsH1
                    ? <h1>{renderPhotoLink}</h1>
                    : renderPhotoLink)}
                <div className="space-y-baseline">
                  {!isEditingTitles && photo.caption &&
                    <div className={clsx(
                      UPPERCASE_TITLES && 'uppercase',
                      PHOTO_TITLE_SERIF && 'text-medium',
                    )}>
                      {photo.caption}
                    </div>}
                  {(
                    showCameraContent ||
                    showLensContent ||
                    showRecipeContent ||
                    showPlaceContent ||
                    showTagsContent
                  ) &&
                    <div>
                      {(showCameraContent || showLensContent) &&
                        <div className="flex flex-col *:self-start">
                          {showCameraContent &&
                            <PhotoCamera
                              camera={camera}
                              contrast="medium"
                              prefetch={prefetchRelatedLinks}
                            />}
                          {showLensContent &&
                            <PhotoLens
                              lens={lens}
                              contrast="medium"
                              prefetch={prefetchRelatedLinks}
                              includeFocalLength={false}
                            />}
                        </div>}
                      {showRecipeContent && !omRecipe && recipeTitle &&
                        <PhotoRecipe
                          ref={refPhotoRecipe}
                          recipe={recipeTitle}
                          contrast="medium"
                          prefetch={prefetchRelatedLinks}
                          toggleRecipeOverlay={toggleRecipeOverlay}
                          isShowingRecipeOverlay={isShowingRecipeOverlay}
                        />}
                      {showRecipeContent && omRecipe &&
                        recipeTitle && <PhotoOmRecipe
                        ref={refPhotoRecipe}
                        recipe={omRecipe}
                        recipeKey={recipeTitle}
                        contrast="medium"
                        prefetch={prefetchRelatedLinks}
                        toggleRecipeOverlay={toggleRecipeOverlay}
                        isShowingRecipeOverlay={isShowingRecipeOverlay}
                      />}
                      {showTagsContent &&
                        <PhotoTags
                          tags={tags}
                          contrast="medium"
                          prefetch={prefetchRelatedLinks}
                        />}
                    </div>}
                </div>
              </div>
              {/* EXIF Data */}
              <div className={clsx(
                'space-y-baseline',
                !hasTitleContent && !hasMetaContent && '3xl:-mt-baseline',
              )}>
                {!isEditingTitles &&
                  <div className="float-end 3xl:hidden">
                    {renderAdminMenu}
                  </div>}
                {showExifContent &&
                  <>
                    <ul className="text-medium">
                      <li>
                        {photo.focalLength &&
                          <Link
                            href={pathForFocalLength(photo.focalLength)}
                            className="hover:text-main active:text-medium"
                          >
                            {photo.focalLengthFormatted}
                          </Link>}
                        {photo.digitalZoomRatioFormatted &&
                          <>
                            {' '}
                            <Tooltip
                              content="Digital zoom"
                              sideOffset={3}
                              supportMobile
                            >
                              <span className={clsx(
                                'text-extra-dim',
                                'decoration-dotted underline-offset-[3px]',
                                'hover:underline',
                              )}>
                                {photo.digitalZoomRatioFormatted}
                              </span>
                            </Tooltip>
                          </>}
                        {(
                          photo.focalLengthIn35MmFormatFormatted &&
                          // eslint-disable-next-line @stylistic/max-len
                          photo.focalLengthIn35MmFormatFormatted !== photo.focalLengthFormatted
                        ) &&
                          <>
                            {' '}
                            <Tooltip
                              content={appText.tooltip['35mm']}
                              sideOffset={3}
                              supportMobile
                            >
                              <span
                                className={clsx(
                                  'text-extra-dim',
                                  'decoration-dotted underline-offset-[3px]',
                                  'hover:underline',
                                )}
                              >
                                {photo.focalLengthIn35MmFormatFormatted}
                              </span>
                            </Tooltip>
                          </>}
                      </li>
                      <li>{photo.fNumberFormatted}</li>
                      <li>{photo.exposureTimeFormatted}</li>
                      <li>{photo.isoFormatted}</li>
                      {photo.exposureCompensationFormatted
                        ? <li>{photo.exposureCompensationFormatted}</li>
                        : ALWAYS_SHOW_EXPOSURE_COMP && <li>0ev</li>}
                    </ul>
                    {showFilmContent && photo.film &&
                      <PhotoFilm
                        ref={refPhotoFilm}
                        film={photo.film}
                        make={photo.make}
                        prefetch={prefetchRelatedLinks}
                        {...fujifilmRecipe && !recipeTitle && {
                          toggleRecipeOverlay,
                          isShowingRecipeOverlay,
                        }}
                      />}
                    {showPlaceContent && photo.location &&
                      <div>
                        <PlaceEntity
                          place={photo.location}
                          contrast="low"
                          className="-translate-x-0.5"
                        />
                      </div>}
                  </>}
              </div>
              {PHOTO_COLOR_BAR &&
                <div className="max-3xl:col-start-2">
                  <PhotoColorBar colorData={photo.colorData} />
                </div>}
              <div className={clsx(
                // Second column on mobile, directly under the color bar
                'max-3xl:col-start-2',
                'flex gap-x-3 gap-y-baseline',
                '3xl:flex-col flex-wrap',
                '3xl:justify-normal',
              )}>
                <PhotoDate
                  photo={photo}
                  className={clsx(
                    'text-medium',
                    // Prevent collision with admin button
                    !hasNonDateContent && isUserSignedIn && '3xl:pr-7',
                  )}
                  // 'createdAt' is a naive datetime which does not require
                  // a timezone and will not cause server/client mismatch
                  timezone={null}
                  hideTime={!SHOW_TAKEN_AT_TIME}
                />
                <div className={clsx(
                  'flex gap-1 translate-y-[0.5px]',
                  'translate-x-[-2.5px]',
                )}>
                  {showZoomControls &&
                      <LoaderButton
                        tooltip={appText.tooltip.zoom}
                        aria-label={appText.tooltip.zoom}
                        icon={<LuExpand size={15} />}
                        onClick={() => refZoomControls.current?.open()}
                        styleAs="link"
                        className="text-medium translate-y-[0.25px]"
                        hideFocusOutline
                      />}
                  {shouldShare &&
                      <ShareButton
                        tooltip={appText.tooltip.sharePhoto}
                        photo={photo}
                        query={shouldShareQuery
                          ? query
                          : undefined}
                        recent={shouldShareRecents
                          ? recent
                          : undefined}
                        year={shouldShareYear
                          ? year
                          : undefined}
                        album={shouldShareAlbum
                          ? album
                          : undefined}
                        tag={shouldShareTag
                          ? primaryTag
                          : undefined}
                        camera={shouldShareCamera
                          ? camera
                          : undefined}
                        lens={shouldShareLens
                          ? lens
                          : undefined}
                        film={shouldShareFilm
                          ? photo.film
                          : undefined}
                        recipe={shouldShareRecipe
                          ? recipeTitle
                          : undefined}
                        focal={shouldShareFocalLength
                          ? photo.focalLength
                          : undefined}
                        prefetch={prefetchRelatedLinks}
                      />}
                  {ALLOW_PUBLIC_DOWNLOADS &&
                      <DownloadButton 
                        className="translate-y-[0.5px] 3xl:translate-y-0"
                        photo={photo} 
                      />}
                </div>
                {showStorageCheck &&
                    <AdminPhotoStorageCheck photo={photo} />}
              </div>
            </DivDebugBaselineGrid>
          </MaskedScroll>
        </div>}
    />
  );
};

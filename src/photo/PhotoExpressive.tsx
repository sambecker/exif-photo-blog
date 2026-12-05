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
import ImageLarge from '@/components/image/ImageLarge';
import { clsx } from 'clsx/lite';
import Link from 'next/link';
import { pathForFocalLength, pathForPhoto } from '@/app/path';
import PhotoTags from '@/tag/PhotoTags';
import PhotoCamera from '../camera/PhotoCamera';
import { cameraFromPhoto } from '@/camera';
import PhotoFilm from '@/film/PhotoFilm';
import { sortTagsArray } from '@/tag';
import DivDebugBaselineGrid from '@/components/DivDebugBaselineGrid';
import PhotoLink from './PhotoLink';
import {
  SHOULD_PREFETCH_ALL_LINKS,
  ALLOW_PUBLIC_DOWNLOADS,
  SHOW_TAKEN_AT_TIME,
  ALWAYS_SHOW_EXPOSURE_COMP,
  UPPERCASE_TITLES,
  PHOTO_TITLE_SERIF,
  PHOTO_COLOR_BAR,
  GEO_PRIVACY_ENABLED,
} from '@/app/config';
import AdminPhotoMenu from '@/admin/AdminPhotoMenu';
import { RevalidatePhoto } from './InfinitePhotoScroll';
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
import { lensFromPhoto } from '@/lens';
import { useAppText } from '@/i18n/state/client';
import AdminPhotoStorageCheck from '@/admin/storage/AdminPhotoStorageCheck';
import { useEditTitlesState } from '@/admin/edit-titles/EditTitlesState';
import { DATA_KEY_PHOTO_LARGE } from '@/admin/edit-titles/EditTitlesProvider';
import FieldsetWithStatus from '@/components/FieldsetWithStatus';
import PlaceEntity from '@/place/PlaceEntity';
import PhotoColorBar from './color/PhotoColorBar';
import ShareButton from '@/share/ShareButton';
import DownloadButton from '@/components/DownloadButton';
import MaskedScroll from '@/components/MaskedScroll';
import useMediaQuery from '@/utility/useMediaQuery';
import PhotoOmRecipe from '@/platforms/om-system/PhotoOmRecipe';
import OmRecipeOverlay from '@/platforms/om-system/OmRecipeOverlay';
import { getFujifilmRecipe, getOmRecipe } from '@/recipe/serialization';
// Photo frame is 90% of the 3:2 matte (`md:h-[90%]` below)
const EXPRESSIVE_PHOTO_FRAME_HEIGHT = 'md:max-h-[90%]';

const containedPhotoHeight = (
  width: number,
  height: number,
  aspectRatio: number,
) => {
  if (width <= 0 || height <= 0) return 0;
  // object-contain letterboxes the bitmap inside the img box
  const fitted = aspectRatio > 0
    ? Math.min(height, width / aspectRatio)
    : height;
  return Math.round(fitted);
};

export default function PhotoExpressive({
  photo,
  className,
  metaSide = 'left',
  priority,
  prefetch = SHOULD_PREFETCH_ALL_LINKS,
  prefetchRelatedLinks = SHOULD_PREFETCH_ALL_LINKS,
  revalidatePhoto,
  showZoomControls: _showZoomControls = true,
  shouldZoomOnFKeydown = true,
  shouldShare = true,
  includeFavoriteInAdminMenu,
  onVisible,
  showAdminKeyCommands,
  showStorageCheck,
}: {
  photo: Photo
  className?: string
  metaSide?: 'left' | 'right'
  priority?: boolean
  prefetch?: boolean
  prefetchRelatedLinks?: boolean
  revalidatePhoto?: RevalidatePhoto
  showZoomControls?: boolean
  shouldZoomOnFKeydown?: boolean
  shouldShare?: boolean
  includeFavoriteInAdminMenu?: boolean
  onVisible?: () => void
  showAdminKeyCommands?: boolean
  showStorageCheck?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null);
  const refPhotoFrame = useRef<HTMLDivElement>(null);
  const [photoHeight, setPhotoHeight] = useState<number>();
  // Side-by-side layout starts at Tailwind's md breakpoint
  const isLargeScreen = useMediaQuery('(min-width: 48rem)');
  const refZoomControls = useRef<ZoomControlsRef>(null);
  const refPhotoRecipe = useRef<HTMLDivElement>(null);
  const refPhotoFilm = useRef<HTMLDivElement>(null);

  const {
    areZoomControlsShown,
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

  const omRecipe = getOmRecipe(photo.recipeData);
  const fujifilmRecipe = getFujifilmRecipe(photo.recipeData);
  const showInlineRecipeOverlay =
    (isShowingRecipeOverlay || shouldDebugRecipeOverlays) &&
    (!omRecipe || isLargeScreen);

  const tags = sortTagsArray(photo.tags);
  const camera = cameraFromPhoto(photo);
  const lens = lensFromPhoto(photo);
  const { recipeTitle } = photo;

  const showExifContent = shouldShowExifDataForPhoto(photo);
  const showCameraContent = shouldShowCameraDataForPhoto(photo);
  const showLensContent = shouldShowLensDataForPhoto(photo);
  const showTagsContent = tags.length > 0;
  const showRecipeContent = shouldShowRecipeDataForPhoto(photo);
  const showFilmContent = shouldShowFilmDataForPhoto(photo);
  const showPlaceContent =
    Boolean(photo.location) &&
    !GEO_PRIVACY_ENABLED;
  const has35mmEquivalent =
    Boolean(photo.focalLengthIn35MmFormatFormatted) &&
    photo.focalLengthIn35MmFormatFormatted !== photo.focalLengthFormatted;
  const focalLengthLink = photo.focalLength
    ? <Link
      href={pathForFocalLength(photo.focalLength)}
      className={clsx(
        'hover:text-main active:text-medium',
        has35mmEquivalent && clsx(
          'decoration-dotted underline-offset-[3px]',
          'hover:underline',
        ),
      )}
    >
      {photo.focalLengthFormatted}
    </Link>
    : null;

  useVisibility({ ref, onVisible });

  useLayoutEffect(() => {
    const frame = refPhotoFrame.current;
    if (!frame || !isLargeScreen) return;

    const update = () => {
      const image = Array.from(frame.getElementsByTagName('img'))
        .find(img => !img.src.startsWith('data:'));
      const target = image ?? frame;
      const next = containedPhotoHeight(
        target.clientWidth,
        target.clientHeight,
        photo.aspectRatio,
      );
      if (next > 0) {
        setPhotoHeight(current => current === next ? current : next);
      }
    };

    const observer = new ResizeObserver(update);
    observer.observe(frame);
    const image = Array.from(frame.getElementsByTagName('img'))
      .find(img => !img.src.startsWith('data:'));
    if (image) observer.observe(image);
    update();
    return () => observer.disconnect();
  }, [isLargeScreen, photo.aspectRatio, photo.id, showZoomControls]);

  const hasTitle = Boolean(photo.title);
  const hasCaption = Boolean(photo.caption);
  const hasTitleContent =
    isEditingTitles ||
    hasTitle ||
    hasCaption;
  // Serif titles carry their own margin. Sans titles with no caption
  // join the meta stack so the gap matches the other block spacing.
  const titleInMetaStack =
    !PHOTO_TITLE_SERIF &&
    hasTitle &&
    !hasCaption &&
    !isEditingTitles;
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
    <div className={clsx(
      PHOTO_TITLE_SERIF && 'mb-1.5 md:mb-5',
    )}>
      <PhotoLink
        photo={photo}
        className={clsx(
          PHOTO_TITLE_SERIF
            ? clsx(
              'font-serif',
              'text-[1.25rem] sm:text-[1.5rem] leading-[1.2]',
            )
            : 'font-bold grow',
          UPPERCASE_TITLES && 'uppercase',
        )}
        prefetch={prefetch}
      />
    </div>;

  // Desktop matte inset (md+); mobile stays full-width like unmatted PhotoLarge
  const matteContentWidthForAspectRatio =
    photo.aspectRatio > 3 / 2 + 0.1
      ? 'md:w-[90%]'
      : photo.aspectRatio >= 1
        ? 'md:w-[80%]'
        : undefined;

  const renderLargePhoto =
    <div
      ref={refPhotoFrame}
      className={clsx(
        'relative',
        'md:flex md:items-center md:justify-center',
        'md:h-[90%]',
        matteContentWidthForAspectRatio,
      )}
    >
      <ZoomControls
        ref={refZoomControls}
        selectImageElement={selectZoomImageElement}
        {...{ isEnabled: showZoomControls, shouldZoomOnFKeydown }}
      >
        <ImageLarge
          className="w-full md:h-full"
          classNameImage="w-full md:object-contain md:h-full"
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

  const renderAdminMenu = (placement?: 'down-right') =>
    <AdminPhotoMenu {...{
      photo,
      revalidatePhoto,
      includeFavorite: includeFavoriteInAdminMenu,
      showKeyCommands: showAdminKeyCommands,
      // Meta on left: drop below the trigger and extend toward the photo
      ...placement === 'down-right' && {
        side: 'bottom',
        align: 'start',
      },
    }} />;

  const photoContainerClassName = clsx(
    // Mobile: full-width within site margins (PhotoLarge); md+: matted 3:2
    'w-full',
    'md:flex md:items-center md:justify-center md:aspect-3/2',
  );

  const metaAlignClass = metaSide === 'left'
    ? 'md:text-right md:items-end'
    : 'md:text-left md:items-start';

  const renderMeta =
    <DivDebugBaselineGrid className={clsx(
      'flex flex-col gap-y-2 md:gap-y-baseline',
      'w-full',
      metaAlignClass,
    )}>
      <div className={clsx(
        'w-full min-w-0',
        'grid grid-cols-2 md:grid-cols-1',
        'gap-x-0.5 sm:gap-x-1',
        'gap-y-2 md:gap-y-baseline',
      )}>
        <div className="pr-3 md:pr-0 min-w-0">
          {!isEditingTitles &&
            <div className={clsx(
              // Mirror corners:
              // top-right when meta is right, top-left when left
              // (avoid flex on this parent — it disables float)
              'hidden md:block',
              metaSide === 'left' ? 'float-start' : 'float-end',
            )}>
              {renderAdminMenu(metaSide === 'left' ? 'down-right' : undefined)}
            </div>}
          {isEditingTitles
            ? <div className={clsx(
              'space-y-2 mb-2 w-full',
              'md:[&_input]:text-sm',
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
            : hasTitle && !titleInMetaStack && renderPhotoLink}
          <div className={clsx(
            'space-y-1.5 md:space-y-baseline',
            // Keep the column width so right-aligned text can ellipsize
            metaSide === 'left' &&
              'md:flex md:flex-col md:items-end md:w-full md:min-w-0',
            metaSide === 'left' && 'md:*:max-w-full md:*:min-w-0',
          )}>
            {titleInMetaStack && renderPhotoLink}
            {!isEditingTitles && photo.caption &&
              <div className={clsx(
                'text-medium',
                UPPERCASE_TITLES && 'uppercase',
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
              <div className={clsx(
                metaSide === 'left' &&
                  'md:flex md:flex-col md:items-end md:w-full md:min-w-0',
                metaSide === 'left' && 'md:*:max-w-full md:*:min-w-0',
              )}>
                {(showCameraContent || showLensContent) &&
                  <div className={clsx(
                    'flex flex-col w-full min-w-0',
                    metaSide === 'left'
                      // eslint-disable-next-line @stylistic/max-len
                      ? 'md:*:self-end md:*:max-w-full md:*:min-w-0 *:self-start'
                      : '*:self-start',
                  )}>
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
                {showRecipeContent && omRecipe && recipeTitle &&
                  <PhotoOmRecipe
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
                    className={metaSide === 'left'
                      ? 'md:items-end md:*:max-w-full md:*:min-w-0'
                      : undefined}
                  />}
              </div>}
          </div>
        </div>
        <div className={clsx(
          'relative',
          'space-y-1.5 md:space-y-baseline',
          // Mobile: left-align with date in column 2; md+ follows meta side.
          // Full width on the left so right-aligned rows can ellipsize.
          'flex flex-col items-start w-full min-w-0',
          metaSide === 'left'
            ? 'md:items-end md:*:max-w-full md:*:min-w-0'
            : 'md:items-start',
          !hasTitleContent && !hasMetaContent && 'md:-mt-baseline',
          // Room for absolutely positioned ••• (float is ignored inside flex)
          isUserSignedIn && !isEditingTitles && 'max-md:pr-7',
        )}>
          {!isEditingTitles &&
            <div className="absolute top-0 right-0 z-10 md:hidden">
              {renderAdminMenu()}
            </div>}
          {showExifContent &&
            <>
              <ul className="text-medium">
                {(photo.focalLength || photo.fNumberFormatted) &&
                  <li className={clsx(
                    'flex gap-x-3',
                    metaSide === 'left' && 'md:justify-end',
                  )}>
                    {focalLengthLink && (has35mmEquivalent
                      ? <Tooltip
                        content={`${appText.tooltip['35mm']}: ${
                          photo.focalLengthIn35MmFormatFormatted
                        }`}
                        sideOffset={3}
                        supportMobile
                        triggerIsFocusable
                      >
                        {focalLengthLink}
                      </Tooltip>
                      : focalLengthLink)}
                    {photo.digitalZoomRatioFormatted &&
                      <Tooltip content="Digital zoom" sideOffset={3}
                        supportMobile>
                        <span className={clsx(
                          'text-extra-dim',
                          'decoration-dotted underline-offset-[3px]',
                          'hover:underline',
                        )}>
                          {photo.digitalZoomRatioFormatted}
                        </span>
                      </Tooltip>}
                    {photo.fNumberFormatted &&
                      <span>{photo.fNumberFormatted}</span>}
                  </li>}
                {(
                  photo.isoFormatted ||
                  photo.exposureTimeFormatted ||
                  photo.exposureCompensationFormatted ||
                  ALWAYS_SHOW_EXPOSURE_COMP
                ) &&
                  <li className={clsx(
                    'flex gap-x-3',
                    metaSide === 'left' && 'md:justify-end',
                  )}>
                    {photo.exposureTimeFormatted &&
                      <span>{photo.exposureTimeFormatted}</span>}
                    {photo.isoFormatted &&
                      <span>{photo.isoFormatted}</span>}
                    {photo.exposureCompensationFormatted
                      ? <span>{photo.exposureCompensationFormatted}</span>
                      : ALWAYS_SHOW_EXPOSURE_COMP && <span>0ev</span>}
                  </li>}
              </ul>
              {showFilmContent && photo.film &&
                <PhotoFilm
                  ref={refPhotoFilm}
                  film={photo.film}
                  make={photo.make}
                  prefetch={prefetchRelatedLinks}
                  badged={false}
                  contrast="medium"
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
          <PhotoDate
            photo={photo}
            className={clsx(
              'text-medium',
              // Clear space for floated admin menu
              !hasNonDateContent && isUserSignedIn && (
                metaSide === 'left' ? 'md:pl-7' : 'md:pr-7'
              ),
            )}
            timezone={null}
            hideTime={!SHOW_TAKEN_AT_TIME}
          />
          {PHOTO_COLOR_BAR && photo.colorData &&
            <PhotoColorBar
              colorData={photo.colorData}
              className={clsx(
                // Small screens: top of this column, beside the title
                'max-md:order-first',
                PHOTO_TITLE_SERIF
                  // Serif title line box: size × leading-[1.2]
                  ? 'h-[1.5rem] sm:h-[1.8rem]'
                  // Sans title uses the body line height
                  : 'h-[1.1875rem] md:h-[1.25rem]',
              )}
            />}
          <div className={clsx(
            'flex gap-1 translate-y-[0.5px]',
            'translate-x-[-2.5px]',
            metaSide === 'left' && 'md:translate-x-[2.5px]',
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
                prefetch={prefetchRelatedLinks}
              />}
            {ALLOW_PUBLIC_DOWNLOADS &&
              <DownloadButton
                className="translate-y-[0.5px]"
                photo={photo}
              />}
          </div>
          {showStorageCheck &&
            <AdminPhotoStorageCheck photo={photo} />}
        </div>
      </div>
    </DivDebugBaselineGrid>;

  return (
    <div
      ref={ref}
      className={clsx(
        'w-full flex justify-center',
        className,
      )}
      {...{ [DATA_KEY_PHOTO_LARGE]: true }}
    >
      <div className={clsx(
        'w-full max-w-[1400px]',
        'flex flex-col items-center',
        'max-md:gap-2',
        'md:flex-row md:justify-center',
        // Meta left of photo:
        // Reverse row so photo stays first in DOM for mobile
        metaSide === 'left' && 'md:flex-row-reverse',
      )}>
        <div className="w-full md:flex-1 md:min-w-0 max-w-5xl">
          {showZoomControls
            ? <div className={photoContainerClassName}>
              {renderLargePhoto}
            </div>
            : <Link
              href={pathForPhoto({ photo })}
              className={photoContainerClassName}
              prefetch={prefetch}
            >
              {renderLargePhoto}
            </Link>}
        </div>
        <div className={clsx(
          'w-full min-w-0',
          'md:relative md:w-48 md:shrink-0 md:self-stretch lg:w-56',
        )}>
          <div className={clsx(
            'w-full',
            'md:absolute md:inset-0 md:flex md:items-center',
          )}>
            <MaskedScroll
              direction="vertical"
              setMaxSize={false}
              fadeSize={120}
              animationDuration={0.7}
              className={clsx(
                'w-full min-w-0 md:min-h-0',
                'max-md:overflow-visible! max-md:[mask-image:none]!',
                EXPRESSIVE_PHOTO_FRAME_HEIGHT,
              )}
              style={isLargeScreen && photoHeight
                ? { maxHeight: photoHeight }
                : undefined}
            >
              {renderMeta}
            </MaskedScroll>
          </div>
        </div>
      </div>
    </div>
  );
}

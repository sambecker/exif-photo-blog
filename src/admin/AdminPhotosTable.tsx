'use client';

import { Photo, titleForPhoto } from '@/photo';
import AdminTable from './AdminTable';
import { Fragment } from 'react';
import PhotoSmall from '@/photo/PhotoSmall';
import { clsx } from 'clsx/lite';
import { pathForAdminPhotoEdit } from '@/app/path';
import { COLOR_SORT_ENABLED } from '@/app/config';
import PhotoDate from '@/photo/PhotoDate';
import EditButton from './EditButton';
import { useAppState } from '@/app/AppState';
import { RevalidatePhoto } from '@/photo/InfinitePhotoScroll';
import PhotoSyncButton from './PhotoSyncButton';
import { Timezone } from '@/utility/timezone';
import { photoNeedsToBeUpdated } from '@/photo/update';
import PhotoVisibilityIcon from '@/photo/visibility/PhotoVisibilityIcon';
import { doesPhotoHaveDefaultVisibility } from '@/photo/visibility';
import UpdateTooltip from '@/photo/update/UpdateTooltip';
import PhotoColors from '@/photo/color/PhotoColors';
import SyncColorButton from '@/photo/color/SyncColorButton';
import ColorDot from '@/photo/color/ColorDot';
import { getKeyColorFromPhoto } from '@/photo/color/client';
import AdminPhotoMenu from './AdminPhotoMenu';
import PhotoLink from '@/photo/PhotoLink';

export default function AdminPhotosTable({
  photos,
  onLastPhotoVisible,
  revalidatePhoto,
  photoIdsSyncing = [],
  hasAiContentGeneration,
  dateType = 'createdAt',
  canEdit = true,
  canSync,
  timezone,
  shouldScrollIntoViewOnExternalSync,
  updateMode,
  debugColorData,
}: {
  photos: Photo[],
  onLastPhotoVisible?: () => void
  revalidatePhoto?: RevalidatePhoto
  photoIdsSyncing?: string[]
  hasAiContentGeneration: boolean
  dateType?: 'createdAt' | 'updatedAt'
  canEdit?: boolean
  canSync?: boolean
  timezone?: Timezone
  shouldScrollIntoViewOnExternalSync?: boolean
  // Only sync color data where possible
  updateMode?: boolean
  debugColorData?: boolean
}) {
  const { invalidateSwr } = useAppState();

  const opacityForPhotoId = (photoId: string) =>
    photoIdsSyncing.length > 0 && !photoIdsSyncing.includes(photoId)
      ? 'opacity-40'
      : undefined;

  return (
    <AdminTable>
      {photos.map((photo, index) =>
        <Fragment key={photo.id}>
          <PhotoSmall
            photo={photo}
            prefetch={false}
            onVisible={index === photos.length - 1
              ? onLastPhotoVisible
              : undefined}
            className={opacityForPhotoId(photo.id)}
          />
          <div className={clsx(
            'flex flex-col lg:flex-row min-w-0 gap-x-3',
            opacityForPhotoId(photo.id),
          )}>
            <span
              key={photo.id}
              className="lg:min-w-[50%] flex items-center gap-1.5"
            >
              {COLOR_SORT_ENABLED &&
                <span className="inline-flex shrink-0">
                  <ColorDot
                    color={getKeyColorFromPhoto(photo)}
                    title="Key Color"
                    size="small"
                    className="mr-1"
                  />
                </span>}
              <span className={clsx(
                'truncate',
                photo.hidden && 'text-dim',
              )}>
                <PhotoLink
                  photo={photo}
                  prefetch={false}
                  showHover
                >
                  {titleForPhoto(photo, false)}
                </PhotoLink>
                {debugColorData && photo.colorData &&
                  <div>
                    <PhotoColors colorData={photo.colorData} />
                  </div>}
              </span>
              {!doesPhotoHaveDefaultVisibility(photo) &&
                <span className={clsx(
                  'inline-flex items-center',
                  photo.hidden && 'text-dim',
                )}>
                  <PhotoVisibilityIcon photo={photo} />
                </span>}
              {photoNeedsToBeUpdated(photo) &&
                <span>
                  <UpdateTooltip photo={photo} />
                </span>}
              {photo.priorityOrder !== null &&
                <span className={clsx(
                  'px-[5px] py-[3px] sm:ml-[3px]',
                  'text-xs leading-none',
                  'bg-medium text-main rounded-sm',
                )}>
                  {photo.priorityOrder}
                </span>}
            </span>
            <div className={clsx(
              'flex min-w-0 gap-1.5 w-full',
              'lg:w-[50%] uppercase',
              'text-dim',
            )}>
              <PhotoDate
                {...{ photo, dateType, timezone }}
                className="truncate"
              />
            </div>
          </div>
          <div className={clsx(
            'flex flex-nowrap',
            'gap-2 items-center',
          )}>
            {canEdit &&
              <EditButton path={pathForAdminPhotoEdit(photo)} />}
            {canSync &&
              <PhotoSyncButton
                photo={photo}
                onSyncComplete={invalidateSwr}
                isSyncingExternal={photoIdsSyncing.includes(photo.id)}
                hasAiContentGeneration={hasAiContentGeneration}
                disabled={photoIdsSyncing.length > 0}
                className={opacityForPhotoId(photo.id)}
                shouldConfirm={!updateMode}
                shouldToast
                shouldScrollIntoViewOnExternalSync={
                  shouldScrollIntoViewOnExternalSync}
                updateMode={updateMode}
              />}
            {debugColorData &&
              <SyncColorButton photoId={photo.id} />}
            <AdminPhotoMenu
              photo={photo}
              revalidatePhoto={revalidatePhoto}
              disabled={photoIdsSyncing.includes(photo.id)}
              alwaysVisible
            />
          </div>
        </Fragment>)}
    </AdminTable>
  );
}

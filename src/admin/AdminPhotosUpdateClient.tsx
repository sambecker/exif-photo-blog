'use client';

import { Photo } from '@/photo';
import AdminPhotosTable from '@/admin/AdminPhotosTable';
import Note from '@/components/Note';
import AdminPage from '@/admin/AdminPage';
import { PATH_ADMIN_PHOTOS } from '@/app/path';
import { useEffect, useRef, useState } from 'react';
import { syncPhotosAction } from '@/photo/actions';
import { useRouter } from 'next/navigation';
import ResponsiveText from '@/components/primitives/ResponsiveText';
import { LiaBroomSolid } from 'react-icons/lia';
import ProgressButton from '@/components/primitives/ProgressButton';
import ErrorNote from '@/components/ErrorNote';
import {
  getPhotosUpdateStatusText,
  isPhotoOnlyMissingColorData,
} from '@/photo/update';
import IconPlay from '@/components/icons/IconPlay';
import IconPause from '@/components/icons/IconPause';
import Spinner from '@/components/Spinner';
import useWakeLock from '@/utility/useWakeLock';
import useDocumentTitle from '@/utility/useDocumentTitle';

const SYNC_BATCH_SIZE_MAX = 3;

export default function AdminPhotosUpdateClient({
  photos,
  hasAiContentGeneration,
}: {
  photos: Photo[]
  hasAiContentGeneration: boolean
}) {
  // Use refs for non-reactive while loop state
  const photoIdsToSync = useRef(photos.map(photo => photo.id));
  const errorRef = useRef<Error>(undefined);
  const isPausedRef = useRef(false);
  const isRunningRef = useRef(false);

  // Use state for updating progress button and error UI
  const [updateCount, setUpdateCount] = useState(photos.length);
  const [statusText, setStatusText] =
    useState(getPhotosUpdateStatusText(photos));
  const [photoIdsSyncing, setPhotoIdsSyncing] = useState<string[]>([]);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<Error>();
  const [isUpdating, setIsUpdating] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  useWakeLock(isUpdating);

  const updatingCount = photoIdsSyncing.length ||
    Math.min(updateCount, SYNC_BATCH_SIZE_MAX);
  const updatingStatusText = isUpdating
    ? `${updatingCount} of ${updateCount} photos updating`
    : undefined;

  useDocumentTitle(updatingStatusText);

  const router = useRouter();

  useEffect(() => {
    if (photos.length === 0 && !error && !errorRef.current) {
      router.push(PATH_ADMIN_PHOTOS);
    }
  }, [photos.length, router, error]);

  const syncPhotos = async () => {
    isRunningRef.current = true;
    isPausedRef.current = false;
    setIsPaused(false);
    setIsUpdating(true);
    errorRef.current = undefined;
    setError(undefined);

    while (photoIdsToSync.current.length > 0) {
      if (isPausedRef.current) { break; }

      const photoIds = photoIdsToSync.current
        .slice(0, SYNC_BATCH_SIZE_MAX);
      setPhotoIdsSyncing(photoIds);
      await syncPhotosAction(photoIds.map(id => ({
        photoId: id,
        onlySyncColorData: isPhotoOnlyMissingColorData(
          photos.find(photo => photo.id === id),
        ),
      })))
        .then(syncedPhotoIds => {
          photoIdsToSync.current = photoIdsToSync.current.filter(
            id => !syncedPhotoIds.includes(id),
          );
          const photosRemaining = photos
            .filter(({ id }) => photoIdsToSync.current.includes(id));
          setStatusText(getPhotosUpdateStatusText(photosRemaining));
          setUpdateCount(photosRemaining.length);
          setProgress(
            (photos.length - photoIdsToSync.current.length) /
            photos.length,
          );
          router.refresh();
        })
        .catch(e => {
          errorRef.current = e;
          setError(e);
        });
      if (errorRef.current) { break; }
    }

    const didPause = isPausedRef.current &&
      photoIdsToSync.current.length > 0 &&
      !errorRef.current;

    setPhotoIdsSyncing([]);
    setIsUpdating(false);
    isRunningRef.current = false;

    if (didPause) {
      setIsPaused(true);
    } else {
      setProgress(0);
      setIsPaused(false);
      isPausedRef.current = false;
    }

    router.refresh();
  };

  return (
    <AdminPage
      backLabel="Photos"
      backPath={PATH_ADMIN_PHOTOS}
      breadcrumb={<ResponsiveText shortText="Updates">
        Updates ({updateCount})
      </ResponsiveText>}
      accessory={<ProgressButton
        primary={!isUpdating}
        icon={isUpdating
          ? <IconPause
            size={15}
            className="translate-y-px"
          />
          : <IconPlay
            size={15}
            className="translate-y-px"
          />}
        hideText="never"
        progress={progress}
        isLoading={false}
        tooltip={isUpdating
          ? 'Pause updates'
          : updateCount === 1
            ? 'Update 1 photo'
            : `Update all ${updateCount} photos`}
        onClick={async () => {
          if (isRunningRef.current) {
            isPausedRef.current = true;
            return;
          }

          if (isPaused) {
            await syncPhotos();
            return;
          }

          if (window.confirm([
            'Are you sure you want to begin syncing',
            updateCount === 1
              ? '1 photo?'
              : `${updateCount} photos?`,
            'Browser must remain open while syncing.',
          ].join(' '))) {
            await syncPhotos();
          }
        }}
      >
        {isUpdating
          ? 'Updating ...'
          : 'Update All'}
      </ProgressButton>}
    >
      <div className="space-y-6">
        {error && <ErrorNote>
          <span className="font-bold">
            Issue syncing:
          </span>
          {' '}
          {error.message}
        </ErrorNote>}
        <Note
          color="blue"
          icon={isUpdating
            ? <Spinner size={16} color="text" />
            : <LiaBroomSolid size={18} />}
        >
          <div className="space-y-1.5">
            <div className="font-bold">
              {isUpdating
                ? updatingStatusText
                : isPaused
                  ? <>Updates paused: {statusText}</>
                  : <>
                    <span className="max-sm:hidden">Photo updates: </span>
                    {statusText}
                  </>}
            </div>
            {isUpdating
              ? <>Leave browser open until updates complete</>
              : isPaused
                ? <>Press play to continue updating remaining photos</>
                : <>
                  Sync to capture new EXIF fields, optimize image data,
                  {' '}
                  use AI to generate missing text (if configured)
                </>}
          </div>
        </Note>
        <div className="space-y-4">
          <AdminPhotosTable
            photos={photos}
            photoIdsSyncing={photoIdsSyncing}
            hasAiContentGeneration={hasAiContentGeneration}
            canEdit={false}
            canSync={true}
            dateType="updatedAt"
            shouldScrollIntoViewOnExternalSync
            updateMode
          />
        </div>
      </div>
    </AdminPage>
  );
}

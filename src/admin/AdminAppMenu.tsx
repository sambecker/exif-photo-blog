'use client';

import {
  PATH_ADMIN_ALBUMS,
  PATH_ADMIN_CONFIGURATION,
  PATH_ADMIN_INSIGHTS,
  PATH_ADMIN_PHOTOS,
  PATH_ADMIN_PHOTOS_UPDATES,
  PATH_ADMIN_RECIPES,
  PATH_ADMIN_TAGS,
  PATH_ADMIN_UPLOADS,
} from '@/app/path';
import { useAppState } from '@/app/AppState';
import { useUploadState } from '@/admin/upload/UploadState';
import { clsx } from 'clsx/lite';
import AdminAppInfoIcon from './AdminAppInfoIcon';
import { signOutAction } from '@/auth/actions';
import { useMemo } from 'react';
import IconPhoto from '@/components/icons/IconPhoto';
import IconUpload from '@/components/icons/IconUpload';
import IconRecipe from '@/components/icons/IconRecipe';
import IconTag from '@/components/icons/IconTag';
import IconFolder from '@/components/icons/IconFolder';
import IconSignOut from '@/components/icons/IconSignOut';
import IconBroom from '@/components/icons/IconBroom';
import IconAdminArrow from '@/components/icons/IconAdminArrow';
import InsightsIndicatorDot from './insights/InsightsIndicatorDot';
import Spinner from '@/components/Spinner';
import { useAppText } from '@/i18n/state/client';
import SwitcherItemMenu from '@/components/switcher/SwitcherItemMenu';
import { MoreMenuSection } from '@/components/more/MoreMenu';
import { FiXSquare } from 'react-icons/fi';
import { useSelectPhotosState } from './select/SelectPhotosState';
import { useEditTitlesState } from './edit-titles/EditTitlesState';
import IconAlbum from '@/components/icons/IconAlbum';
import IconEdit from '@/components/icons/IconEdit';
import { HEIGHT_CLASS } from '@/components/switcher/SwitcherItem';
import { TbSquareRoundedCheck, TbSquareRoundedX } from 'react-icons/tb';
import useClearCache from './useClearCache';
import { SHOW_ADMIN_NAV_UPDATE_INDICATOR } from '@/app/config';

const labelWithTrailingEllipsis = (text: string) => {
  const match = text.match(/^(.*?)\s*(\.{3}|…)\s*$/);
  if (!match?.[1]) { return { label: text }; }
  return {
    label: match[1],
    annotation: match[2],
  };
};

export default function AdminAppMenu({
  isOpen,
  setIsOpen,
}: {
  isOpen?: boolean
  setIsOpen?: (isOpen: boolean) => void
}) {
  const {
    photosCountTotal = 0,
    photosCountNeedSync = 0,
    uploadsCount = 0,
    albumsCount = 0,
    tagsCount = 0,
    recipesCount = 0,
    isLoadingAdminData,
    refreshAdminData,
    clearAuthStateAndRedirectIfNecessary,
  } = useAppState();

  const { startUpload } = useUploadState();

  const {
    isSelectingPhotos,
    startSelectingPhotos,
    stopSelectingPhotos,
  } = useSelectPhotosState();

  const {
    isEditingTitles,
    startEditingTitles,
    stopEditingTitles,
  } = useEditTitlesState();

  const appText = useAppText();

  const clearCache = useClearCache();

  const sectionUpload: MoreMenuSection = useMemo(() => ({ items: [{
    label: appText.admin.uploadPhotos,
    icon: <IconUpload
      size={15}
      className="translate-x-[0.5px] translate-y-[0.5px]"
    />,
    annotation: isLoadingAdminData &&
      <Spinner className="translate-y-[1.5px]" />,
    action: startUpload,
  }]}), [appText, isLoadingAdminData, startUpload]);

  const sectionMain: MoreMenuSection = useMemo(() => {
    const items: MoreMenuSection['items'] = [];

    if (uploadsCount) {
      items.push({
        label: appText.admin.uploadPlural,
        annotation: `${uploadsCount}`,
        icon: <IconFolder
          size={15}
          className="translate-x-[0.5px] translate-y-[0.5px]"
        />,
        href: PATH_ADMIN_UPLOADS,
      });
    }
    if (photosCountNeedSync) {
      items.push({
        label: appText.admin.updatePlural,
        annotation: <>
          <span className="mr-3 text-blue-500">
            {photosCountNeedSync}
          </span>
          <InsightsIndicatorDot
            className="inline-block translate-y-[-1px]"
            colorOverride="blue"
            size="small"
          />
        </>,
        icon: <IconBroom
          size={18}
          className="translate-y-[-0.5px]"
        />,
        href: PATH_ADMIN_PHOTOS_UPDATES,
      });
    }
    if (photosCountTotal) {
      items.push({
        label: appText.admin.managePhotos,
        ...photosCountTotal && {
          annotation: `${photosCountTotal}`,
        },
        icon: <IconPhoto
          size={15}
          className="translate-x-[-0.5px] translate-y-[0.5px]"
        />,
        href: PATH_ADMIN_PHOTOS,
      });
    }
    if (albumsCount) {
      items.push({
        label: appText.admin.manageAlbums,
        annotation: `${albumsCount}`,
        icon: <IconAlbum
          size={15}
          className="translate-x-[-0.5px] translate-y-[0.5px]"
        />,
        href: PATH_ADMIN_ALBUMS,
      });
    }
    if (tagsCount) {
      items.push({
        label: appText.admin.manageTags,
        annotation: `${tagsCount}`,
        icon: <IconTag
          size={15}
          className="translate-y-[1.5px]"
        />,
        href: PATH_ADMIN_TAGS,
      });
    }
    if (recipesCount) {
      items.push({
        label: appText.admin.manageRecipes,
        annotation: `${recipesCount}`,
        icon: <IconRecipe
          size={17}
          className="translate-x-[-0.5px]"
        />,
        href: PATH_ADMIN_RECIPES,
      });
    }
    if (photosCountTotal) {
      items.push({
        ...labelWithTrailingEllipsis(isSelectingPhotos
          ? appText.admin.selectPhotosExit
          : appText.admin.selectPhotos),
        icon: isSelectingPhotos
          ? <TbSquareRoundedX
            size={17}
            className="translate-x-[-0.5px] translate-y-[1px]"
          />
          : <TbSquareRoundedCheck
            size={17}
            className="translate-x-[-0.5px] translate-y-[1px]"
          />,
        action: isSelectingPhotos
          ? stopSelectingPhotos
          : startSelectingPhotos,
      });
      items.push({
        ...labelWithTrailingEllipsis(isEditingTitles
          ? appText.admin.editTitlesExit
          : appText.admin.editTitles),
        icon: isEditingTitles
          ? <FiXSquare
            size={15}
            className="translate-x-[-0.75px] translate-y-[0.5px]"
          />
          : <IconEdit
            size={17}
            className="translate-x-[-0.5px] translate-y-[0.5px]"
          />,
        action: isEditingTitles
          ? stopEditingTitles
          : startEditingTitles,
      });
    }
    items.push({
      label: appText.admin.app,
      icon: <AdminAppInfoIcon
        size="small"
        className="translate-x-[-0.5px]"
      />,
      sections: [{
        items: [{
          label: appText.admin.appInsightsShort,
          href: PATH_ADMIN_INSIGHTS,
        }, {
          label: appText.admin.appConfigShort,
          href: PATH_ADMIN_CONFIGURATION,
        }],
      }, {
        items: [{
          label: appText.admin.clearCache,
          action: clearCache,
        }],
      }],
    });

    return { items };
  }, [
    appText,
    isSelectingPhotos,
    startSelectingPhotos,
    stopSelectingPhotos,
    isEditingTitles,
    startEditingTitles,
    stopEditingTitles,
    photosCountNeedSync,
    photosCountTotal,
    recipesCount,
    albumsCount,
    tagsCount,
    uploadsCount,
    clearCache,
  ]);

  const sectionSignOut: MoreMenuSection = useMemo(() => ({
    items: [{
      label: appText.auth.signOut,
      icon: <IconSignOut size={15} />,
      action: () => signOutAction().then(clearAuthStateAndRedirectIfNecessary),
    }],
  }), [appText.auth.signOut, clearAuthStateAndRedirectIfNecessary]);

  const sections = useMemo(() =>
    [sectionUpload, sectionMain, sectionSignOut]
  , [sectionUpload, sectionMain, sectionSignOut]);

  const showUpdateIndicator =
    SHOW_ADMIN_NAV_UPDATE_INDICATOR &&
    photosCountNeedSync > 0;

  return (
    <SwitcherItemMenu
      {...{ isOpen, setIsOpen }}
      icon={<div className="relative w-full">
        <div className={`w-full ${HEIGHT_CLASS} overflow-hidden`}>
          <div data-admin-arrows className={clsx(
            'relative flex flex-col items-center gap-2',
            // Closed: show up arrow; open: slide to down
            // (icon 24px + gap 8px; center in 32px viewport)
            'translate-y-[-28px]',
          )}>
            <IconAdminArrow direction="down" />
            <IconAdminArrow direction="up" />
          </div>
        </div>
        {showUpdateIndicator &&
          <InsightsIndicatorDot
            colorOverride="blue"
            size="small"
            top={5}
            right={8}
          />}
      </div>}
      align="end"
      sideOffset={10}
      onOpen={refreshAdminData}
      sections={sections}
      ariaLabel="Admin Menu"
      classNameButtonOpen={clsx(
        '[&_[data-admin-arrows]]:translate-y-[4px]',
        '[&_[data-admin-arrows]]:duration-300',
      )}
    />
  );
}

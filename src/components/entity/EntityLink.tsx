'use client';

import {
  ComponentProps,
  MouseEventHandler,
  ReactNode,
  RefObject,
  useState,
} from 'react';
import LabeledIcon, { LabeledIconType } from '../primitives/LabeledIcon';
import Badge from '../Badge';
import { clsx } from 'clsx/lite';
import LinkWithStatus from '../LinkWithStatus';
import Spinner from '../Spinner';
import ResponsiveText from '../primitives/ResponsiveText';
import { SHOW_CATEGORY_IMAGE_HOVERS } from '@/app/config';
import PhotosHover from '@/photo/PhotosHover';
import { getPhotosCachedAction } from '@/photo/actions';
import { PhotoQueryOptions } from '@/db';
import {
  PHOTO_PREVIEW_QUERY_OPTIONS,
  PHOTOS_TO_SHOW_PER_CATEGORY,
} from '@/image-response';

export interface EntityLinkExternalProps {
  ref?: RefObject<HTMLSpanElement | null>
  // Naked -> Unadorned links which flow seamlessly into surrounding text
  type?: LabeledIconType | 'naked'
  badged?: boolean
  badgeType?: ComponentProps<typeof Badge>['type']
  contrast?: ComponentProps<typeof Badge>['contrast']
  uppercase?: boolean
  prefetch?: boolean
  suppressSpinner?: boolean
  className?: string
  truncate?: boolean
  hoverCount?: number
  hoverType?: 'auto' | 'text' | 'image' | 'none'
  hoverQueryOptions?: PhotoQueryOptions
  hoverDescription?: string
  labelAria?: string
}

export default function EntityLink({
  ref,
  icon,
  iconBadgeStart,
  iconBadgeEnd,
  label,
  labelAria,
  labelForHover,
  labelSmall,
  iconWide,
  type,
  badged,
  badgeType = 'small',
  contrast = 'medium',
  path = '', // Make link optional for debugging purposes
  pathTarget,
  onClick,
  hoverCount = 0,
  hoverType = 'auto',
  hoverQueryOptions,
  hoverDescription,
  prefetch,
  title,
  action,
  truncate = true,
  className,
  classNameIcon,
  uppercase,
  suppressSpinner,
  debug,
}: {
  icon: ReactNode
  iconBadgeStart?: ReactNode
  iconBadgeEnd?: ReactNode
  label: ReactNode
  labelForHover?: ReactNode
  labelSmall?: ReactNode
  iconWide?: boolean
  path?: string
  pathTarget?: ComponentProps<typeof LinkWithStatus>['target']
  onClick?: MouseEventHandler<HTMLAnchorElement>
  prefetch?: boolean
  title?: string
  action?: ReactNode
  className?: string
  classNameIcon?: string
  uppercase?: boolean
  debug?: boolean
} & EntityLinkExternalProps) {
  const [isLoading, setIsLoading] = useState(false);

  const hasBadgeIcon = Boolean(
    iconBadgeStart ||
    iconBadgeEnd ||
    badgeType === 'medium',
  );

  const showsLabeledIcon = Boolean(
    icon &&
    !(badged && hasBadgeIcon) &&
    type !== 'text-only',
  );

  const showsBadgeMediumIcon = Boolean(
    icon &&
    badged &&
    badgeType === 'medium',
  );

  const replacesIconWhenLoading =
    isLoading &&
    !suppressSpinner &&
    (showsLabeledIcon || showsBadgeMediumIcon);

  const classForContrast = () => {
    switch (contrast) {
      case 'low':
        return 'text-dim';
      case 'high':
        return 'text-main';
      case 'frosted':
        return 'text-black';
      default:
        return 'text-medium';
    }
  };

  const canShowHover =
    !isLoading &&
    hoverCount > 0;

  const showHoverImage =
    canShowHover && SHOW_CATEGORY_IMAGE_HOVERS && (
      hoverType === 'auto' ||
      hoverType === 'image'
    );

  const showHoverText =
    canShowHover && (
      (hoverType === 'auto' && !SHOW_CATEGORY_IMAGE_HOVERS) ||
      hoverType === 'text'
    );

  const renderLabel = (useForHover?: boolean) =>
    <ResponsiveText shortText={useForHover ? undefined : labelSmall}>
      {useForHover ? (labelForHover ?? label) : label}
    </ResponsiveText>;

  const renderLink = (useForHover?: boolean) =>
    <LinkWithStatus
      href={path}
      aria-label={labelAria}
      className={clsx(
        'peer',
        'inline-flex items-center gap-2 max-w-full truncate',
        classForContrast(),
        path && !badged && contrast !== 'frosted' &&
          'hover:text-gray-900 dark:hover:text-gray-100',
        path && !badged && 'active:text-medium!',
      )}
      isLoading={isLoading}
      setIsLoading={setIsLoading}
      target={pathTarget}
      onClick={onClick}
    >
      <LabeledIcon {...{
        icon: badged && hasBadgeIcon && !useForHover
          ? undefined
          : icon,
        iconWide: badged && hasBadgeIcon && !useForHover
          ? undefined
          : iconWide,
        prefetch,
        title,
        type: useForHover || type === 'naked' ? 'icon-first' : type,
        uppercase,
        className: useForHover ? 'text-white' : undefined,
        classNameIcon: clsx(
          !useForHover && 'text-dim',
          classNameIcon,
        ),
        loading: !useForHover && replacesIconWhenLoading && showsLabeledIcon,
        debug,
      }}>
        {badged && !useForHover
          ? <Badge
            type={badgeType}
            contrast={contrast}
            className={clsx(
              'translate-y-[-0.5px]',
              hasBadgeIcon && '*:flex *:items-center',
              hasBadgeIcon && badgeType === 'medium'
                ? '*:gap-[5px]'
                : '*:gap-1',
              suppressSpinner && isLoading && 'opacity-50',
            )}
            uppercase
            interactive
          >
            {badgeType === 'medium' &&
              <span className={clsx(
                'relative inline-flex items-center justify-center',
                'translate-y-[0.5px]',
              )}>
                <span className={clsx(
                  replacesIconWhenLoading &&
                    showsBadgeMediumIcon &&
                    'invisible',
                )}>
                  {icon}
                </span>
                {replacesIconWhenLoading && showsBadgeMediumIcon &&
                  <span className={clsx(
                    'absolute inset-0',
                    'flex items-center justify-center',
                  )}>
                    <Spinner
                      size={14}
                      className={contrast === 'frosted'
                        ? 'text-neutral-500'
                        : undefined}
                      color={contrast === 'frosted' ? 'text' : undefined}
                    />
                  </span>}
              </span>}
            {badgeType !== 'medium' && iconBadgeStart}
            {renderLabel(useForHover)}
            {badgeType !== 'medium' && iconBadgeEnd}
          </Badge>
          : <span className={clsx(
            'text-content',
            truncate && 'inline-flex max-w-full *:truncate',
            'decoration-dotted underline-offset-[4px]',
            'decoration-gray-300 dark:decoration-gray-600',
          )}>
            {renderLabel(useForHover)}
          </span>}
      </LabeledIcon>
    </LinkWithStatus>;

  const renderWithHover = (link: ReactNode, className?: string) =>
    showHoverImage
      ? <PhotosHover
        hoverKey={path}
        header={renderLink(true)}
        description={hoverDescription}
        photosCount={hoverCount}
        maxPhotos={PHOTOS_TO_SHOW_PER_CATEGORY}
        getPhotos={() =>
          getPhotosCachedAction({
            ...hoverQueryOptions,
            ...PHOTO_PREVIEW_QUERY_OPTIONS,
          })}
        color={contrast === 'frosted' ? 'frosted-light' : undefined}
        className={className}
      >
        {link}
      </PhotosHover>
      : link;

  if (type === 'naked') {
    return renderWithHover(
      <LinkWithStatus
        href={path}
        aria-label={labelAria}
        className={className}
        isLoading={isLoading}
        setIsLoading={setIsLoading}
        target={pathTarget}
        onClick={onClick}
        prefetch={prefetch}
      >
        {label}
      </LinkWithStatus>,
      'inline',
    );
  }

  return (
    <span
      ref={ref}
      className={clsx(
        'inline-flex items-center gap-2',
        'max-w-full overflow-hidden select-none',
        // Underline link text when action is hovered
        '[&:has(.action:hover)_.text-content]:underline',
        !truncate && 'shrink-0',
        className,
      )}
    >
      {renderWithHover(renderLink())}
      {action &&
        <span className="action shrink-0">
          {action}
        </span>}
      {showHoverText &&
        <span className="hidden peer-hover:inline text-dim">
          {hoverCount}
        </span>}
      {isLoading && !suppressSpinner && !replacesIconWhenLoading &&
        <Spinner
          className={clsx(
            badged && 'translate-y-[0.5px]',
            contrast === 'frosted' && 'text-neutral-500',
          )}
          color={contrast === 'frosted' ? 'text' : undefined}
        />}
    </span>
  );
}

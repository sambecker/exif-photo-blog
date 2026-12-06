'use client';

import { ReactNode, useRef, useEffect } from 'react';
import {
  SharedHoverProps,
  useIsHoverBeingShown,
  useSharedHoverState,
} from '../shared-hover/state';
import clsx from 'clsx/lite';
import { useAppState } from '@/app/AppState';

export default function SharedHover({
  hoverKey: key,
  children,
  content,
  className,
  width,
  height,
  offsetAbove = -1,
  offsetBelow = -6,
  color,
}: {
  hoverKey: string
  children :ReactNode
  content: ReactNode
  className?: string
  width: number
  height: number
  offsetAbove?: number
  offsetBelow?: number
  color?: SharedHoverProps['color']
}) {
  const ref = useRef<HTMLDivElement>(null);

  const { supportsHover } = useAppState();

  const {
    showHover,
    dismissHover,
    renderHover,
  } = useSharedHoverState();

  const isHovering = useIsHoverBeingShown(key);

  useEffect(() => {
    const trigger = ref.current;
    return () => dismissHover?.(trigger);
  }, [dismissHover]);

  useEffect(() => {
    if (isHovering) {
      renderHover?.(key, content);
    }
  }, [isHovering, renderHover, key, content]);

  return (
    <div
      className={clsx('max-w-full', className)}
      ref={ref}
      onMouseEnter={() => supportsHover &&
        showHover?.(ref.current, {
          key,
          content,
          width,
          height,
          offsetAbove,
          offsetBelow,
          color,
        })}
      onMouseLeave={() => supportsHover &&
        dismissHover?.(ref.current)}
    >
      {children}
    </div>
  );
}

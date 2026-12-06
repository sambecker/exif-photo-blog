'use client';

import {
  ReactNode,
  useEffect,
  useRef,
  useState,
  ComponentProps,
  FocusEvent,
} from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import ComponentSurface from './surface/ComponentSurface';
import clsx from 'clsx/lite';
import useClickInsideOutside from '@/utility/useClickInsideOutside';
import KeyCommand from './KeyCommand';
import { clearGlobalFocus } from '@/utility/dom';
import { useAppState } from '@/app/AppState';

// iOS Safari focuses a control after pointerup, including when a menu
// closes onto a `triggerIsFocusable` child. Radix treats any focus that
// isn't mid-pointerdown as keyboard focus and opens the tooltip instantly,
// which flashes it. Only Tab / arrow focus should open it.
let lastInteractionWasKeyboard = false;
let inputModalityListenersBound = false;

const bindInputModalityListeners = () => {
  if (inputModalityListenersBound || typeof document === 'undefined') return;
  inputModalityListenersBound = true;
  document.addEventListener('keydown', event => {
    if (event.key === 'Tab' || event.key.startsWith('Arrow')) {
      lastInteractionWasKeyboard = true;
    }
  }, true);
  document.addEventListener('pointerdown', () => {
    lastInteractionWasKeyboard = false;
  }, true);
};

const preventTooltipOpenOnPointerFocus = (
  event: FocusEvent<HTMLElement>,
) => {
  if (!lastInteractionWasKeyboard) event.preventDefault();
};

export default function TooltipPrimitive({
  content: contentProp,
  children,
  className,
  classNameTrigger: classNameTriggerProp,
  color,
  keyCommand,
  keyCommandModifier,
  supportMobile,
  triggerIsFocusable,
  animateLarge,
  disableHoverableContent,
  delayDuration = 100,
  skipDelayDuration = 300,
  align,
  side,
  sideOffset = 10,
  debug,
}: {
  content?: ReactNode
  children: ReactNode
  className?: string
  classNameTrigger?: string
  color?: ComponentProps<typeof ComponentSurface>['color']
  keyCommand?: string
  keyCommandModifier?: ComponentProps<typeof KeyCommand>['modifier']
  supportMobile?: boolean
  // Set when `children` already contains a button or link, to avoid nesting
  // interactive elements. Otherwise the trigger renders as a real button.
  triggerIsFocusable?: boolean
  animateLarge?: boolean
  disableHoverableContent?: boolean
  // Tooltip.Provider
  delayDuration?: number
  skipDelayDuration?: number
  // Tooltip.Content
  align?: ComponentProps<typeof Tooltip.Content>['align']
  side?: ComponentProps<typeof Tooltip.Content>['side']
  sideOffset?: number
  debug?: boolean
}) {
  const refTrigger = useRef<HTMLButtonElement>(null);
  const refContent = useRef<HTMLDivElement>(null);

  const [isOpen, setIsOpen] = useState(false);

  const { supportsHover } = useAppState();

  const includeButton = supportMobile && supportsHover === false;

  useEffect(() => {
    bindInputModalityListeners();
  }, []);

  useClickInsideOutside({
    htmlElements: [refTrigger, refContent],
    onClickOutside: () => setIsOpen(false),
    // Pages can render hundreds of tooltips, so only listen while open
    shouldListenToClicks: includeButton && isOpen,
  });

  const classNameTrigger = clsx(
    'cursor-default inline-flex',
    classNameTriggerProp,
  );

  const content = keyCommand
    ? <div className="-mr-0.5 whitespace-nowrap">
      {contentProp}
      {' '}
      <KeyCommand {...{ modifier: keyCommandModifier }}>
        {keyCommand}
      </KeyCommand>
    </div>
    : contentProp;

  return (
    <Tooltip.Provider {...{ delayDuration, skipDelayDuration }}>
      <Tooltip.Root
        open={(includeButton ? isOpen : undefined) || debug}
        disableHoverableContent={disableHoverableContent}
      >
        <Tooltip.Trigger
          asChild
          onFocus={preventTooltipOpenOnPointerFocus}
        >
          {!triggerIsFocusable
            ? <button
              ref={refTrigger}
              type="button"
              onClick={() => {
                if (includeButton) { setIsOpen(!isOpen); }
                // Blur after clicking to prevent keyboard focus being stuck
                // when tooltip is combined with a button
                clearGlobalFocus();
              }}
              className={clsx('link', classNameTrigger)}
            >
              {children}
            </button>
            // Non-interactive pass-through: `children` supplies the
            // focusable element, this onClick only clears focus afterward
            /* eslint-disable-next-line
              jsx-a11y/no-static-element-interactions,
              jsx-a11y/click-events-have-key-events */
            : <span
              className={classNameTrigger}
              onClick={clearGlobalFocus}
            >
              {children}
            </span>}
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            ref={refContent}
            align={align}
            side={side}
            sideOffset={sideOffset}
            className={clsx(
              // Entrance animations
              animateLarge
                ? 'data-[side=top]:animate-fade-in-from-bottom-large'
                : 'data-[side=top]:animate-fade-in-from-bottom',
              animateLarge
                ? 'data-[side=bottom]:animate-fade-in-from-top-large'
                : 'data-[side=bottom]:animate-fade-in-from-top',
              // Extra collision padding
              'mx-2',
              // Z-index above
              'z-100',
            )}
          >
            {content &&
              <ComponentSurface {...{
                color,
                className: clsx('rounded-xl', className),
              }}>
                {content}
              </ComponentSurface>}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
};

import { ReactNode } from 'react';
import { clsx } from 'clsx/lite';
import Spinner from '../Spinner';

// Match Icon slot width (`w-[14px]`) and LoaderButton's overlay spinner.
const SPINNER_SIZE = 14;

export default function Icon({
  children,
  className,
  iconClassName,
  wide,
  loading,
  debug,
}: {
  children: ReactNode
  className?: string
  iconClassName?: string
  wide?: boolean
  loading?: boolean
  debug?: boolean,
}) {
  return (
    <span className={clsx(
      'relative',
      'h-[0.95rem]',
      'sm:h-[1rem] *:translate-y-[2.5px]',
      wide ? 'w-[28px]' : 'w-[14px]',
      'inline-flex items-center justify-center shrink-0',
      debug && 'bg-gray-300 dark:bg-gray-700',
      className,
    )}>
      <span className={clsx(iconClassName, loading && 'invisible')}>
        {children}
      </span>
      {loading &&
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner size={SPINNER_SIZE} />
        </span>}
    </span>
  );
}

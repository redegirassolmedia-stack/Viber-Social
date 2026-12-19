import { useState } from 'react';
import { initialsFromName } from '../../lib/format.ts';

interface AvatarProps {
  name: string;
  src?: string;
  color?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: 'h-7 w-7 text-[11px]',
  sm: 'h-9 w-9 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-20 w-20 text-2xl',
};

export function Avatar({
  name,
  src,
  color = '#5B18F5',
  size = 'md',
  online = false,
  className = '',
}: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(src && !failed);

  return (
    <span className={`relative inline-flex shrink-0 ${className}`}>
      {showImage ? (
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`${SIZE_MAP[size]} rounded-full object-cover bg-[#E0E4FC] dark:bg-[#241C6E]`}
        />
      ) : (
        <span
          aria-label={name}
          className={`${SIZE_MAP[size]} rounded-full inline-flex items-center justify-center font-semibold text-white select-none`}
          style={{ backgroundColor: color }}
        >
          {initialsFromName(name)}
        </span>
      )}
      {online && (
        <span
          aria-label="Online"
          title="Online"
          className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-600 ring-2 ring-white dark:ring-[#130F42]"
        />
      )}
    </span>
  );
}

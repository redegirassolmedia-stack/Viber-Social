interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  className?: string;
}

export function Logo({ size = 'md', className = '' }: LogoProps) {
  const heightClass =
    size === 'sm' ? 'h-9' : size === 'lg' ? 'h-16 sm:h-20' : 'h-11';

  return (
    <span className={`inline-flex items-center whitespace-nowrap shrink-0 ${className}`}>
      <img
        src="/assets/aistudio/logo_3a456ca7.png"
        alt="Viber Social"
        referrerPolicy="no-referrer"
        className={`${heightClass} w-auto max-w-[190px] object-contain shrink-0 select-none dark:drop-shadow-[0_0_8px_rgba(192,132,252,0.5)]`}
      />
    </span>
  );
}

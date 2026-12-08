import Image from 'next/image';
import Link from 'next/link';
import { cn } from '@/lib/utils';

export function Logo({
  href = '/',
  compact = false,
  className,
}: {
  href?: string;
  compact?: boolean;
  className?: string;
}) {
  return (
    <Link
      href={href}
      aria-label="HireKit home"
      className={cn('inline-flex items-center gap-2.5 font-semibold tracking-tight text-ink', className)}
    >
      <Image
        src="/brand/hirekit-logo.png"
        alt=""
        width={36}
        height={36}
        priority
        className="h-9 w-9 rounded-xl object-contain"
      />
      <span className="text-[17px] leading-none">
        HireKit
        {!compact && (
          <span className="mt-1 block text-[10px] font-medium uppercase tracking-[0.18em] text-ink-faint">
            Application kit
          </span>
        )}
      </span>
    </Link>
  );
}

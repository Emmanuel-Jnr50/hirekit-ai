import Link from 'next/link';
import { Sparkles } from 'lucide-react';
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
      className={cn('flex items-center gap-2.5 font-semibold tracking-tight text-ink', className)}
    >
      <span className="grid h-9 w-9 place-items-center rounded-2xl bg-ink text-volt-300 shadow-sm">
        <Sparkles className="h-4 w-4" />
      </span>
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

import { Loader2 } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

type Variant = 'primary' | 'secondary' | 'ghost' | 'outline';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  loading?: boolean;
  fullWidth?: boolean;
}

const base =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed';

const variants: Record<Variant, string> = {
  primary:
    'bg-volt-300 text-ink shadow-sm hover:bg-volt-400 focus-visible:outline-ink disabled:bg-silver-200 disabled:text-ink-faint',
  secondary:
    'bg-ink text-white shadow-sm hover:bg-ink/90 focus-visible:outline-ink disabled:bg-silver-300',
  outline:
    'border border-silver-300 bg-white/80 text-ink hover:border-silver-400 hover:bg-silver-100 focus-visible:outline-ink disabled:text-silver-400',
  ghost: 'text-ink-soft hover:bg-silver-100 hover:text-ink focus-visible:outline-ink',
};

export function buttonClasses({
  variant = 'primary',
  fullWidth = false,
  className,
}: {
  variant?: Variant;
  fullWidth?: boolean;
  className?: string;
} = {}) {
  return cn(base, variants[variant], fullWidth && 'w-full', className);
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'primary', loading = false, fullWidth = false, children, disabled, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={buttonClasses({ variant, fullWidth, className })}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
});

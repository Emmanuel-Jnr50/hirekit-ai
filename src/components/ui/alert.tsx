import { cn } from '@/lib/utils';

export function Alert({
  children,
  tone = 'error',
  className,
}: {
  children: React.ReactNode;
  tone?: 'error' | 'success' | 'info';
  className?: string;
}) {
  const tones = {
    error: 'border-red-200 bg-red-50 text-red-800',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    info: 'border-volt-300 bg-volt-50 text-volt-900',
  } as const;

  return (
    <div
      role="status"
      className={cn('rounded-2xl border px-3.5 py-2.5 text-sm', tones[tone], className)}
    >
      {children}
    </div>
  );
}

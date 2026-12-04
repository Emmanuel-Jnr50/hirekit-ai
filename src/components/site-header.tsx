import { Logo } from '@/components/logo';

export function SiteHeader({
  children,
  homeHref = '/',
}: {
  children?: React.ReactNode;
  homeHref?: string;
}) {
  return (
    <header className="fixed inset-x-0 top-3 z-50 px-3 sm:top-5 sm:px-6">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 rounded-full border border-white/70 bg-white/80 px-3 shadow-nav backdrop-blur-xl sm:h-16 sm:px-5">
        <Logo href={homeHref} compact className="min-w-0" />
        <nav className="flex items-center gap-1.5 text-sm font-medium sm:gap-2">{children}</nav>
      </div>
    </header>
  );
}

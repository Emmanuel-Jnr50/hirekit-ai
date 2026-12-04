import Link from 'next/link';
import { SiteHeader } from '@/components/site-header';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <SiteHeader>
        <Link
          href="/"
          className="rounded-full px-3 py-2 text-ink-soft transition-colors hover:bg-silver-100 hover:text-ink"
        >
          Home
        </Link>
      </SiteHeader>
      <main className="mx-auto flex max-w-md flex-col px-4 pb-16 pt-28 sm:pt-32">
        <div className="rounded-3xl border border-silver-200 bg-white/90 p-6 shadow-soft backdrop-blur sm:p-8">
          {children}
        </div>
        <p className="mt-6 text-center text-xs text-ink-faint">
          Free during beta. No card. Your data stays yours.
        </p>
      </main>
    </div>
  );
}

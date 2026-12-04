import { redirect } from 'next/navigation';
import Link from 'next/link';
import { FeedbackButton } from '@/components/feedback/feedback-button';
import { SiteHeader } from '@/components/site-header';
import { SignOutButton } from '@/components/sign-out-button';
import { createClient } from '@/lib/supabase/server';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  return (
    <div className="min-h-screen">
      <SiteHeader homeHref="/dashboard">
        <Link
          href="/dashboard"
          className="hidden rounded-full px-3 py-2 text-ink-soft transition-colors hover:bg-silver-100 hover:text-ink sm:inline-flex"
        >
          Dashboard
        </Link>
        <span className="hidden max-w-[180px] truncate text-xs text-ink-faint md:inline">
          {user.email}
        </span>
        <SignOutButton />
      </SiteHeader>
      <main className="mx-auto max-w-5xl px-4 pb-16 pt-28 sm:px-6 sm:pt-32">{children}</main>
      <FeedbackButton />
    </div>
  );
}

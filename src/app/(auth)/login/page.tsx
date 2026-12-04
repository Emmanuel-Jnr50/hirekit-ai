import type { Metadata } from 'next';
import { AuthForm } from '@/components/auth/auth-form';
import { Alert } from '@/components/ui/alert';
import { safeNextPath } from '@/lib/env';

export const metadata: Metadata = { title: 'Sign in' };

export default function LoginPage({
  searchParams,
}: {
  searchParams: { next?: string; error?: string };
}) {
  const next = safeNextPath(searchParams?.next);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-[-0.03em]">Welcome back</h1>
        <p className="mt-1 text-sm text-ink-soft">Sign in to pick up where you left off.</p>
      </div>
      {searchParams?.error && (
        <Alert>We could not complete sign-in. Please try again.</Alert>
      )}
      <AuthForm mode="login" next={next} />
    </div>
  );
}

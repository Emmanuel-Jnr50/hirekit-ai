import type { Metadata } from 'next';
import { AuthForm } from '@/components/auth/auth-form';
import { safeNextPath } from '@/lib/env';

export const metadata: Metadata = { title: 'Create account' };

export default function SignupPage({
  searchParams,
}: {
  searchParams: { next?: string };
}) {
  const next = safeNextPath(searchParams?.next);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-[-0.03em]">Start your first kit</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Free during beta — tailored application kits, no card required.
        </p>
      </div>
      <AuthForm mode="signup" next={next} />
      <p className="text-center text-xs text-ink-faint">
        By continuing you agree to our Terms and Privacy Policy.
      </p>
    </div>
  );
}

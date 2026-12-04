import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Sparkles } from 'lucide-react';
import { KitList } from '@/components/kit/kit-list';
import { NewKitForm } from '@/components/kit/new-kit-form';
import { UploadCVCard } from '@/components/cv/upload-cv-card';
import { createClient } from '@/lib/supabase/server';
import type { ParsedCV } from '@/types/database';

export const metadata: Metadata = { title: 'Dashboard' };

function formatDate(value: string | null) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(value));
}

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile } = user
    ? await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle()
    : { data: null };

  const { data: kits } = user
    ? await supabase
        .from('kits')
        .select('id, title, status, match_score, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
    : { data: null };

  const parsedCV = (profile?.cv_data as ParsedCV | null) ?? null;
  // No paywall yet: free users get full access during the beta.
  const betaUnlimited = !profile || profile.plan === 'free';

  return (
    <div className="animate-fade-in space-y-6 sm:space-y-8">
      <div>
        <p className="pill border border-silver-200 bg-white/80 text-ink-soft shadow-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-volt-500" />
          Dashboard
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
          Welcome, {profile?.full_name || user?.email?.split('@')[0] || 'there'}.
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-ink-soft sm:text-base">
          Generate a tailored CV, cover letter, match score and interview prep for any job.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="relative overflow-hidden rounded-3xl bg-ink p-4 text-white shadow-soft sm:p-5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-volt-400/20 blur-2xl"
          />
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/50">Plan</p>
            <Sparkles className="h-4 w-4 text-volt-300" />
          </div>
          <p className="mt-3 text-2xl font-semibold capitalize text-volt-300">
            {profile?.plan ?? 'free'}
          </p>
          <p className="mt-1 text-xs text-white/50">
            Member since {formatDate(profile?.created_at ?? null)}
          </p>
        </div>

        <div className="card p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
              Kits available
            </p>
            <span className="h-2 w-2 rounded-full bg-volt-400" />
          </div>
          <p className="mt-3 text-2xl font-semibold tracking-tight">
            {betaUnlimited ? 'Unlimited' : profile?.kit_credits ?? 0}
          </p>
          <p className="mt-1 text-xs text-ink-soft">
            {betaUnlimited
              ? 'Free during beta'
              : `${kits?.length ?? 0} kit${(kits?.length ?? 0) === 1 ? '' : 's'} created`}
          </p>
        </div>

        <div className="card col-span-2 p-4 sm:col-span-1 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
              CV status
            </p>
            <CheckCircle2
              className={parsedCV ? 'h-4 w-4 text-volt-600' : 'h-4 w-4 text-silver-400'}
            />
          </div>
          <p className="mt-3 text-2xl font-semibold tracking-tight">
            {parsedCV ? 'Ready' : 'Missing'}
          </p>
          <p className="mt-1 truncate text-xs text-ink-soft">
            {profile?.cv_file_name ?? 'Upload a CV to continue'}
          </p>
        </div>
      </div>

      <UploadCVCard
        initialCV={parsedCV}
        fileName={profile?.cv_file_name ?? null}
        parsedAt={profile?.cv_parsed_at ?? null}
      />

      <NewKitForm hasCV={Boolean(parsedCV)} />

      <div>
        <div className="flex items-end justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Sparkles className="h-4 w-4 text-volt-600" /> Past kits
          </h2>
          <span className="text-xs text-ink-faint">
            {kits?.length ?? 0} total
          </span>
        </div>

        {kits && kits.length > 0 ? (
          <>
            <KitList initialKits={kits} />
            <div className="mt-3">
              <Link
                href="#new-kit"
                className="inline-flex items-center gap-2 rounded-full border border-silver-300 bg-white/80 px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-ink hover:bg-volt-200"
              >
                <Sparkles className="h-4 w-4" /> Tailor for another job
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </>
        ) : (
          <div className="mt-3 rounded-3xl border border-dashed border-silver-300 bg-white/60 px-5 py-10 text-center">
            <span className="mx-auto grid h-11 w-11 place-items-center rounded-2xl bg-volt-200 text-ink">
              <Sparkles className="h-5 w-5" />
            </span>
            <p className="mt-3 text-sm font-semibold">No kits yet</p>
            <p className="mx-auto mt-1 max-w-xs text-sm text-ink-soft">
              Use the form above to generate your first tailored application kit.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

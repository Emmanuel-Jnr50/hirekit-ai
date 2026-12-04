'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Link2, Sparkles, FileText, Building2, MapPin } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

const TONES = [
  { value: 'formal', label: 'Formal' },
  { value: 'friendly', label: 'Friendly' },
  { value: 'confident', label: 'Confident' },
] as const;

type Tone = (typeof TONES)[number]['value'];

type JobPreview = {
  url: string;
  text: string;
  title?: string;
  company?: string;
  location?: string;
  platform: string;
  strategy?: string;
};

const PLATFORM_LABELS: Record<string, string> = {
  linkedin: 'LinkedIn',
  indeed: 'Indeed',
  jobberman: 'Jobberman',
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
  smartrecruiters: 'SmartRecruiters',
  workable: 'Workable',
  workday: 'Workday',
  glassdoor: 'Glassdoor',
  ziprecruiter: 'ZipRecruiter',
  monster: 'Monster',
  dice: 'Dice',
  wellfound: 'Wellfound',
  generic: 'Company careers page',
};

export function NewKitForm({ hasCV }: { hasCV: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<'url' | 'paste'>('url');
  const [jobUrl, setJobUrl] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [tone, setTone] = useState<Tone>('formal');
  const [loading, setLoading] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'reading' | 'writing'>('idle');
  const [preview, setPreview] = useState<JobPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [askForPaste, setAskForPaste] = useState(false);
  const [cvReady, setCvReady] = useState(hasCV);

  useEffect(() => {
    if (hasCV) setCvReady(true);
  }, [hasCV]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setAskForPaste(false);

    // Do not block here based on client-side state; the server checks the saved CV
    // and returns CV_REQUIRED if it is actually missing.

    let payload: Record<string, string> = { tone, source: 'paste' };
    if (mode === 'url') {
      if (!jobUrl.trim()) return setError('Paste a job link or switch to job description.');
    } else {
      if (jobDescription.trim().length < 80) return setError('Please paste a more detailed job description.');
      payload.jobDescription = jobDescription.trim();
    }

    setLoading(true);
    try {
      let job = preview;
      if (mode === 'url' && !job) {
        setPhase('reading');
        const fetchRes = await fetch('/api/job/fetch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: jobUrl.trim() }),
        });
        const fetchData = (await fetchRes.json().catch(() => ({}))) as {
          error?: string;
          askForPaste?: boolean;
          job?: JobPreview;
        };
        if (!fetchRes.ok || !fetchData.job) {
          if (fetchData.askForPaste) {
            setAskForPaste(true);
            setMode('paste');
          }
          throw new Error(fetchData.error || 'Could not read that job link. Paste the description instead.');
        }
        job = fetchData.job;
        setPreview(job);
      }

      if (mode === 'url' && job) {
        payload = {
          tone,
          source: 'url',
          jobUrl: job.url || jobUrl.trim(),
          jobDescription: job.text,
        };
      }

      setPhase('writing');
      const res = await fetch('/api/kits/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        askForPaste?: boolean;
        kitId?: string;
      };

      if (!res.ok) {
        if (data.askForPaste) {
          setAskForPaste(true);
          setMode('paste');
        }
        throw new Error(data.error || 'Could not generate kit.');
      }

      if (data.kitId) {
        router.push(`/kit/${data.kitId}`);
        router.refresh();
      }
    } catch (err) {
      if (!preview) setPhase('idle');
      setError(err instanceof Error ? err.message : 'Could not generate kit.');
    } finally {
      setLoading(false);
      setPhase('idle');
    }
  }

  return (
    <section id="new-kit" className="card scroll-mt-28 p-5 sm:p-6">
      <div className="flex items-center gap-2.5">
        <span className="grid h-8 w-8 place-items-center rounded-2xl bg-ink text-volt-300">
          <Sparkles className="h-4 w-4" />
        </span>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
          New application kit
        </p>
      </div>
      <h2 className="mt-3 text-lg font-semibold tracking-tight">Tailor for a job</h2>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-soft">
        Paste a job link or description. We’ll tailor your saved CV, write a cover letter, score the
        match, and prep interview questions.
      </p>

      <form onSubmit={onSubmit} className="mt-5 space-y-4">
        <div className="flex gap-1 rounded-full bg-silver-100 p-1 text-sm">
          <button
            type="button"
            onClick={() => setMode('url')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-full px-2 py-2 text-[13px] font-medium transition-colors sm:gap-2 sm:px-3 sm:text-sm ${
              mode === 'url' ? 'bg-ink text-white shadow-sm' : 'text-ink-soft hover:text-ink'
            }`}
          >
            <Link2 className="h-4 w-4 shrink-0" /> Job link
          </button>
          <button
            type="button"
            onClick={() => setMode('paste')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-full px-2 py-2 text-[13px] font-medium transition-colors sm:gap-2 sm:px-3 sm:text-sm ${
              mode === 'paste' ? 'bg-ink text-white shadow-sm' : 'text-ink-soft hover:text-ink'
            }`}
          >
            <FileText className="h-4 w-4 shrink-0" /> Paste description
          </button>
        </div>

        {mode === 'url' ? (
          <Field
            label="Job posting URL"
            htmlFor="jobUrl"
            hint="Works with LinkedIn, Jobberman, Greenhouse, Lever, Ashby, Workable and most careers pages."
          >
            <Input
              id="jobUrl"
              type="text"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="linkedin.com/jobs/view/… or company.com/careers/role"
              value={jobUrl}
              onChange={(e) => {
                setJobUrl(e.target.value);
                setPreview(null);
              }}
            />
          </Field>
        ) : (
          <Field label="Job description" htmlFor="jobDescription" hint="Paste the full job posting for best results.">
            <textarea
              id="jobDescription"
              rows={8}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Paste the job title, responsibilities, requirements..."
              className="w-full rounded-2xl border border-silver-400 bg-white px-3.5 py-2.5 text-sm leading-6 text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none focus:ring-2 focus:ring-volt-200"
            />
          </Field>
        )}

        {askForPaste && mode === 'paste' && (
          <Alert tone="info">We couldn’t reliably read that link. Paste the job description below and generate again.</Alert>
        )}

        {preview && (
          <div className="rounded-2xl border border-silver-200 bg-silver-50 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
              Found on {PLATFORM_LABELS[preview.platform] ?? 'job page'}
            </p>
            <p className="mt-1 text-sm font-semibold text-ink">
              {preview.title ?? 'Job posting'}
            </p>
            {(preview.company || preview.location) && (
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-soft">
                {preview.company && (
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="h-3.5 w-3.5" /> {preview.company}
                  </span>
                )}
                {preview.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" /> {preview.location}
                  </span>
                )}
              </div>
            )}
            <p className="mt-1.5 text-[11px] text-ink-faint">
              {preview.text.length.toLocaleString()} characters of job text read
            </p>
          </div>
        )}

        <div>
          <p className="mb-2 block text-sm font-medium text-ink">Cover letter tone</p>
          <div className="flex flex-wrap gap-2">
            {TONES.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => setTone(t.value)}
                className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                  tone === t.value
                    ? 'bg-volt-300 text-ink'
                    : 'border border-silver-200 bg-white text-ink-soft hover:border-silver-300 hover:bg-silver-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {error && <Alert>{error}</Alert>}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button
            type="submit"
            loading={loading}
            disabled={loading}
            className="w-full sm:w-auto"
          >
            {phase === 'reading'
              ? 'Reading job post...'
              : phase === 'writing'
                ? 'Writing your kit...'
                : (
                  <>
                    <Sparkles className="h-4 w-4" /> Generate kit
                  </>
                )}
          </Button>
          {!cvReady && (
            <p className="text-xs text-ink-faint">
              If you just uploaded a CV, continue — we’ll verify it on the server.
            </p>
          )}
        </div>
      </form>
    </section>
  );
}

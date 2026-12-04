import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Layers,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AppPreview } from '@/components/landing/app-preview';
import { Logo } from '@/components/logo';
import { SiteHeader } from '@/components/site-header';
import { buttonClasses } from '@/components/ui/button';

const features = [
  {
    icon: ShieldCheck,
    title: 'Tailored, never fabricated',
    body: 'Your CV is rewritten around the role — and every missing skill is flagged, not invented.',
  },
  {
    icon: Layers,
    title: 'Four assets, one pass',
    body: 'A tailored CV, cover letter, match score and 10 interview Q&As from a single job posting.',
  },
  {
    icon: Download,
    title: 'Edit, save, export',
    body: 'Tweak every line, keep it in your dashboard, and download a clean, ATS-friendly file.',
  },
];

const proof = ['Free during beta', 'No card required', 'PDF or DOCX'];

export default function HomePage() {
  return (
    <div className="min-h-screen overflow-x-clip">
      <SiteHeader>
        <Link
          href="/login"
          className="hidden rounded-full px-3 py-2 text-ink-soft transition-colors hover:bg-silver-100 hover:text-ink sm:inline-flex"
        >
          Sign in
        </Link>
        <Link
          href="/signup"
          className="inline-flex items-center gap-1.5 rounded-full bg-volt-300 px-4 py-2 font-semibold text-ink transition-colors hover:bg-volt-400"
        >
          Get started
        </Link>
      </SiteHeader>

      <main>
        <section className="relative px-4 pb-16 pt-32 sm:px-6 sm:pt-40 lg:pb-24 lg:pt-44">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-16 -z-10 mx-auto h-[34rem] max-w-5xl bg-grid mask-fade opacity-70"
          />

          <div className="mx-auto grid max-w-6xl items-center gap-14 lg:grid-cols-[1.02fr_0.98fr] lg:gap-10">
            <div className="animate-fade-in text-center lg:text-left">
              <span className="pill border border-silver-300 bg-white/80 text-ink-soft shadow-sm backdrop-blur">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-volt-500 opacity-60" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-volt-500" />
                </span>
                AI application kits · now in beta
              </span>

              <h1 className="mt-6 text-balance text-5xl font-semibold leading-[0.94] tracking-[-0.045em] sm:text-6xl lg:text-7xl xl:text-[5.25rem]">
                One CV.{' '}
                <span className="relative inline-block whitespace-nowrap">
                  <span className="relative z-10">Every job.</span>
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-1 -z-0 h-[0.26em] -rotate-1 rounded-full bg-volt-300 sm:bottom-1.5"
                  />
                </span>
              </h1>

              <p className="mx-auto mt-6 max-w-xl text-balance text-base leading-7 text-ink-soft sm:text-lg lg:mx-0">
                Turn any job posting into a tailored CV, cover letter, match score and interview
                prep — in minutes, not evenings.
              </p>

              <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center lg:justify-start">
                <Link
                  href="/signup"
                  className={buttonClasses({ fullWidth: true, className: 'sm:w-auto' })}
                >
                  Create my first kit <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="#sample"
                  className={buttonClasses({
                    variant: 'outline',
                    fullWidth: true,
                    className: 'sm:w-auto',
                  })}
                >
                  <Sparkles className="h-4 w-4" /> See a sample kit
                </Link>
              </div>

              <ul className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-medium text-ink-soft lg:justify-start">
                {proof.map((item) => (
                  <li key={item} className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-volt-500" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div id="sample" className="scroll-mt-32 pt-4 lg:pt-0">
              <AppPreview />
            </div>
          </div>
        </section>

        <section className="px-4 pb-16 sm:px-6 lg:pb-24">
          <div className="mx-auto grid max-w-6xl gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="group rounded-3xl border border-silver-200 bg-white/70 p-6 shadow-soft backdrop-blur transition-colors hover:bg-white"
              >
                <span className="grid h-10 w-10 place-items-center rounded-2xl bg-ink text-volt-300 transition-transform group-hover:-rotate-3">
                  <Icon className="h-5 w-5" />
                </span>
                <h2 className="mt-4 text-base font-semibold tracking-tight">{title}</h2>
                <p className="mt-1.5 text-sm leading-6 text-ink-soft">{body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="px-4 pb-16 sm:px-6">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-4xl bg-ink px-6 py-12 text-center text-white sm:px-12 sm:py-16">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-volt-400/25 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-32 -left-20 h-72 w-72 rounded-full bg-white/5 blur-3xl"
            />
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-volt-300">
              Stop rewriting the same CV
            </p>
            <h2 className="mx-auto mt-3 max-w-2xl text-balance text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
              Your next application deserves better than copy-paste.
            </h2>
            <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-white/65">
              Upload once. Generate a complete, honest application kit for every role you want.
            </p>
            <div className="mt-7 flex justify-center">
              <Link href="/signup" className={buttonClasses()}>
                Start free <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-silver-200/80 px-4 py-8 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 text-xs text-ink-faint sm:flex-row">
          <Logo compact />
          <p>© {new Date().getFullYear()} HireKit. Built for honest applications.</p>
        </div>
      </footer>
    </div>
  );
}

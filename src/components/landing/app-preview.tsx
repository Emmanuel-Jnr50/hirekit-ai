import { Check, Sparkles } from 'lucide-react';

const tabs = [
  { label: 'CV', active: true },
  { label: 'Cover', active: false },
  { label: 'Match', active: false },
  { label: 'Interview', active: false },
];

const bullets = [
  'Led end-to-end design for checkout, lifting conversion 18%',
  'Built a 12-person design system used across 4 squads',
  'Partnered with research to cut onboarding drop-off by 31%',
];

export function AppPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[520px]">
      <div className="absolute -inset-8 -z-10 rounded-[3rem] bg-volt-300/35 blur-3xl" />

      <div className="absolute inset-x-5 -bottom-5 top-10 -z-10 rotate-3 rounded-[2.25rem] border border-ink/10 bg-ink" />
      <div className="absolute inset-x-10 -bottom-9 top-16 -z-20 -rotate-2 rounded-[2.25rem] border border-silver-300 bg-silver-200/80" />

      <div className="relative overflow-hidden rounded-[2rem] border border-white/80 bg-white shadow-float">
        <div className="flex items-center justify-between gap-2 border-b border-silver-200 bg-silver-50/80 px-4 py-3">
          <div className="flex gap-1.5" aria-hidden="true">
            <span className="h-2 w-2 rounded-full bg-silver-400" />
            <span className="h-2 w-2 rounded-full bg-silver-300" />
            <span className="h-2 w-2 rounded-full bg-volt-400" />
          </div>
          <span className="rounded-full border border-silver-200 bg-white px-2.5 py-1 text-[10px] font-medium text-ink-faint">
            app.hirekit.co
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-volt-200 px-2 py-1 text-[10px] font-semibold text-volt-900">
            <Sparkles className="h-2.5 w-2.5" /> Ready
          </span>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                Application kit
              </p>
              <p className="mt-1 truncate text-base font-semibold tracking-tight">
                Senior Product Designer
              </p>
              <p className="text-xs text-ink-soft">Northwind · Remote</p>
            </div>
            <div
              className="grid h-14 w-14 shrink-0 place-items-center rounded-full p-[5px]"
              style={{
                background: 'conic-gradient(#d9ff1f 0 92%, #e5e7df 92% 100%)',
              }}
            >
              <div className="grid h-full w-full place-items-center rounded-full bg-white">
                <span className="text-sm font-bold leading-none">92</span>
                <span className="text-[7px] font-medium uppercase tracking-wide text-ink-faint">
                  match
                </span>
              </div>
            </div>
          </div>

          <div className="flex gap-1 rounded-full bg-silver-100 p-1">
            {tabs.map((tab) => (
              <span
                key={tab.label}
                className={
                  tab.active
                    ? 'flex-1 rounded-full bg-ink px-2 py-1.5 text-center text-[11px] font-semibold text-white'
                    : 'flex-1 rounded-full px-2 py-1.5 text-center text-[11px] font-medium text-ink-soft'
                }
              >
                {tab.label}
              </span>
            ))}
          </div>

          <div className="rounded-2xl border border-silver-200 bg-silver-50/60 p-3.5">
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                Tailored CV
              </p>
              <span className="rounded-full border border-silver-200 bg-white px-2 py-0.5 text-[9px] font-medium text-ink-soft">
                ATS-friendly
              </span>
            </div>
            <p className="mt-2.5 text-[13px] font-semibold tracking-tight">Jordan Adeyemi</p>
            <p className="text-[10px] text-ink-soft">Product Designer · Lagos, NG</p>

            <p className="mt-3 text-[9px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
              Experience
            </p>
            <div className="mt-1.5 space-y-1.5">
              {bullets.map((line) => (
                <p key={line} className="flex gap-1.5 text-[10px] leading-4 text-ink-soft">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-volt-500" />
                  {line}
                </p>
              ))}
            </div>

            <div className="mt-3 rounded-xl bg-volt-100 px-2.5 py-1.5 text-[9px] font-medium text-volt-900">
              Rewritten for this job’s keywords — nothing invented.
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-[10px] text-ink-soft">
            <span className="inline-flex items-center gap-1.5">
              <span className="grid h-4 w-4 place-items-center rounded-full bg-ink text-volt-300">
                <Check className="h-2.5 w-2.5" />
              </span>
              10 interview answers
            </span>
            <span className="rounded-full border border-silver-200 bg-white px-2 py-1">
              Tailored in 48s
            </span>
          </div>
        </div>
      </div>

      <div className="absolute -right-3 top-24 hidden rotate-2 items-center gap-2 rounded-2xl border border-white/80 bg-white/95 px-3 py-2 text-xs font-semibold shadow-soft backdrop-blur sm:flex">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-volt-300">
          <Check className="h-3.5 w-3.5" />
        </span>
        3 gaps flagged
      </div>

      <div className="absolute -left-4 bottom-16 hidden -rotate-2 items-center gap-2 rounded-2xl border border-white/80 bg-ink px-3.5 py-2.5 text-xs font-semibold text-white shadow-float sm:flex">
        <Sparkles className="h-3.5 w-3.5 text-volt-300" />
        Cover letter ready
      </div>
    </div>
  );
}

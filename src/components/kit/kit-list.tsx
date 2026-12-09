'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Loader2, Trash2 } from 'lucide-react';

export type KitSummary = {
  id: string;
  title: string;
  status: string;
  match_score: number | null;
  created_at: string;
};

function formatDate(value: string | null) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(value));
}

function MatchMeter({ score }: { score: number | null }) {
  const value = typeof score === 'number' ? Math.max(0, Math.min(100, Math.round(score))) : null;
  const size = 38;
  const stroke = 3.5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - ((value ?? 0) / 100) * circumference;

  return (
    <div
      className="relative grid h-[38px] w-[38px] shrink-0 place-items-center"
      role="meter"
      aria-label="Match score"
      aria-valuenow={value ?? undefined}
      aria-valuemin={0}
      aria-valuemax={100}
      title={value === null ? 'Match score not available' : `Match score: ${value} out of 100`}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          className="text-silver-200"
        />
        {value !== null && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="text-volt-500 transition-[stroke-dashoffset] duration-500"
          />
        )}
      </svg>
      <span className="absolute text-[10px] font-bold tabular-nums leading-none tracking-tight text-ink">
        {value ?? '—'}
      </span>
    </div>
  );
}

export function KitList({ initialKits }: { initialKits: KitSummary[] }) {
  const router = useRouter();
  const [kits, setKits] = useState(initialKits);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setKits(initialKits);
  }, [initialKits]);

  async function removeKit(kit: KitSummary) {
    setDeletingId(kit.id);
    setError(null);
    try {
      const res = await fetch(`/api/kits/${kit.id}`, { method: 'DELETE' });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not delete that kit.');

      setKits((current) => current.filter((item) => item.id !== kit.id));
      setConfirmId(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete that kit.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div>
      {error && (
        <p role="alert" className="mb-2 rounded-2xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          {error}
        </p>
      )}

      <ul className="mt-3 divide-y divide-silver-200 overflow-hidden rounded-3xl border border-silver-200 bg-white shadow-soft">
        {kits.map((kit) => {
          const confirming = confirmId === kit.id;
          const deleting = deletingId === kit.id;

          return (
            <li
              key={kit.id}
              className="group px-4 py-4 transition-colors hover:bg-silver-50 sm:px-5"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/kit/${kit.id}`}
                    className="block truncate text-sm font-semibold tracking-tight hover:text-volt-700"
                  >
                    {kit.title}
                  </Link>
                  <p className="mt-1 text-xs text-ink-faint">
                    {formatDate(kit.created_at)} · <span className="capitalize">{kit.status}</span>
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2 self-center">
                  <MatchMeter score={kit.match_score} />
                  <Link
                    href={`/kit/${kit.id}`}
                    aria-label={`Open ${kit.title}`}
                    className="grid h-9 w-9 place-items-center rounded-full border border-silver-200 bg-white text-ink-soft transition-colors group-hover:border-ink group-hover:bg-volt-300 group-hover:text-ink"
                  >
                    <ArrowUpRight className="h-4 w-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setConfirmId(confirming ? null : kit.id);
                    }}
                    aria-label={`Delete ${kit.title}`}
                    aria-expanded={confirming}
                    className={`grid h-9 w-9 place-items-center rounded-full border bg-white transition-colors ${
                      confirming
                        ? 'border-red-300 text-red-600'
                        : 'border-silver-200 text-ink-faint hover:border-red-200 hover:text-red-600'
                    }`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {confirming && (
                <div className="mt-3 flex flex-col gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs font-medium text-red-800">
                    Delete this kit? This can’t be undone.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => setConfirmId(null)}
                      className="inline-flex h-8 items-center justify-center rounded-full border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-60"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      autoFocus
                      disabled={deleting}
                      onClick={() => void removeKit(kit)}
                      className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full bg-red-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
                    >
                      {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                      {deleting ? 'Deleting…' : 'Delete kit'}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

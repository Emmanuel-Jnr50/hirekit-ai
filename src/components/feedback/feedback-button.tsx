'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Bug, Check, Heart, MessageSquarePlus, Send, Smile, X } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

type Mood = 'love' | 'ok' | 'bug';

const MOODS: Array<{ value: Mood; label: string; icon: typeof Heart }> = [
  { value: 'love', label: 'Love it', icon: Heart },
  { value: 'ok', label: "It's okay", icon: Smile },
  { value: 'bug', label: 'Found a bug', icon: Bug },
];

export function FeedbackButton() {
  const [open, setOpen] = useState(false);
  const [mood, setMood] = useState<Mood | null>(null);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !sending) setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    textareaRef.current?.focus();

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, sending]);

  function close() {
    if (sending) return;
    setOpen(false);
    setError(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = message.trim();
    if (!trimmed) {
      setError('Please write a short message first.');
      return;
    }

    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          mood: mood ?? undefined,
          page: typeof window === 'undefined' ? undefined : window.location.pathname,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not send feedback.');

      setSent(true);
      setMessage('');
      setMood(null);
      window.setTimeout(() => {
        setOpen(false);
        setSent(false);
      }, 1600);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send feedback.');
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setSent(false);
          setError(null);
        }}
        className="fixed bottom-4 right-4 z-40 inline-flex h-11 items-center gap-2 rounded-full border border-silver-200 bg-white/90 px-4 text-sm font-semibold text-ink shadow-nav backdrop-blur transition-colors hover:border-ink hover:bg-volt-200 sm:bottom-6 sm:right-6"
        aria-haspopup="dialog"
      >
        <MessageSquarePlus className="h-4 w-4" />
        Feedback
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-ink/40 p-3 backdrop-blur-sm sm:items-center sm:p-6"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="feedback-title"
            className="w-full max-w-md rounded-3xl border border-silver-200 bg-white p-5 shadow-soft sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="feedback-title" className="text-lg font-semibold tracking-tight">
                  Send feedback
                </h2>
                <p className="mt-1 text-sm text-ink-soft">
                  Testing HireKit? Tell us what worked, what broke, or what confused you.
                </p>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Close feedback"
                disabled={sending}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-silver-200 text-ink-soft transition-colors hover:border-ink hover:bg-silver-100 disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {sent ? (
              <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-6 text-center">
                <span className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-emerald-600 text-white">
                  <Check className="h-5 w-5" />
                </span>
                <p className="mt-3 text-sm font-semibold text-emerald-900">Thanks — feedback sent.</p>
                <p className="mt-1 text-xs text-emerald-800">
                  We read every note while HireKit is in beta.
                </p>
              </div>
            ) : (
              <form onSubmit={onSubmit} className="mt-5 space-y-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-faint">
                    How does it feel?
                  </p>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {MOODS.map(({ value, label, icon: Icon }) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setMood(mood === value ? null : value)}
                        aria-pressed={mood === value}
                        className={`flex flex-col items-center gap-1.5 rounded-2xl border px-2 py-3 text-xs font-semibold transition-colors ${
                          mood === value
                            ? 'border-ink bg-volt-200 text-ink'
                            : 'border-silver-200 bg-white text-ink-soft hover:border-silver-300 hover:bg-silver-50'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <label htmlFor="feedback-message" className="block">
                  <span className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-faint">
                    Your message
                  </span>
                  <textarea
                    id="feedback-message"
                    ref={textareaRef}
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    rows={5}
                    maxLength={4000}
                    placeholder="What were you trying to do? What happened?"
                    className="mt-2 w-full resize-y rounded-2xl border border-silver-300 bg-white px-3.5 py-3 text-sm leading-6 text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none focus:ring-2 focus:ring-volt-200"
                  />
                </label>

                {error && <Alert>{error}</Alert>}

                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-ink-faint">{message.length}/4000</span>
                  <Button type="submit" loading={sending} disabled={!message.trim() || sending}>
                    <Send className="h-4 w-4" /> Send feedback
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}

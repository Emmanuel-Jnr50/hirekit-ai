'use client';

import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { FileText, RefreshCw, UploadCloud } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { ParsedCV } from '@/types/database';

interface UploadCVCardProps {
  initialCV: ParsedCV | null;
  fileName: string | null;
  parsedAt: string | null;
}

function formatDate(value: string | null) {
  if (!value) return null;
  try {
    return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(
      new Date(value),
    );
  } catch {
    return null;
  }
}

export function UploadCVCard({ initialCV, fileName, parsedAt }: UploadCVCardProps) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [cv, setCv] = useState<ParsedCV | null>(initialCV);
  const [currentFileName, setCurrentFileName] = useState(fileName);
  const [currentParsedAt, setCurrentParsedAt] = useState(parsedAt);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const summary = useMemo(() => {
    if (!cv) return null;
    return [
      { label: 'Name', value: cv.full_name || '—' },
      { label: 'Skills', value: String(cv.skills.length) },
      { label: 'Roles', value: String(cv.experience.length) },
      { label: 'Education', value: String(cv.education.length) },
    ];
  }, [cv]);

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    setError(null);
    setSuccess(null);
    const next = event.target.files?.[0] ?? null;
    setFile(next);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!file) {
      setError('Choose a PDF or DOCX file first.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('This file is too large (max 4MB). Export a smaller PDF or DOCX and try again.');
      return;
    }

    setLoading(true);
    try {
      const form = new FormData();
      form.append('file', file);

      const res = await fetch('/api/cv/upload', { method: 'POST', body: form });
      const raw = await res.text();
      let data: {
        error?: string;
        warning?: string | null;
        cv?: ParsedCV;
        fileName?: string;
        parsedAt?: string;
      } = {};
      try {
        data = raw ? (JSON.parse(raw) as typeof data) : {};
      } catch {
        // Non-JSON response (e.g. platform error page / body-size limit).
        if (!res.ok) {
          throw new Error(
            res.status === 413
              ? 'This file is too large to upload. Please use a PDF/DOCX under 4MB.'
              : `Upload failed (${res.status}). Please try again, or use a smaller PDF/DOCX under 4MB.`,
          );
        }
      }

      if (!res.ok) {
        throw new Error(data.error || `Upload failed (${res.status}). Please try again.`);
      }

      setCv(data.cv ?? null);
      setCurrentFileName(data.fileName ?? file.name);
      setCurrentParsedAt(data.parsedAt ?? new Date().toISOString());
      setFile(null);
      setSuccess(data.warning || 'CV uploaded and parsed. We’ll use this for your next kit.');
      router.refresh();
    } catch (err) {
      if (err instanceof TypeError) {
        // Browser network error ("Failed to fetch") — common causes: connection drop,
        // file too large for the platform limit, or request timeout.
        setError(
          'Could not reach the server. Check your connection and try again. If it keeps happening, use a smaller PDF/DOCX (under 4MB).',
        );
      } else {
        setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-2xl bg-volt-200 text-ink">
              <FileText className="h-4 w-4" />
            </span>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
              Your CV
            </p>
          </div>
          <h2 className="mt-3 text-lg font-semibold tracking-tight">
            {cv ? 'CV ready for tailoring' : 'Upload your CV'}
          </h2>
          <p className="mt-1 text-sm leading-6 text-ink-soft">
            Upload once. We extract structured data and save it to your profile. PDF or DOCX, max 4MB.
          </p>
        </div>
        {cv && (
          <div className="shrink-0 rounded-2xl bg-silver-100 px-3 py-2 text-xs text-ink-soft">
            <p className="font-semibold text-ink">{currentFileName || 'Uploaded CV'}</p>
            {formatDate(currentParsedAt) && <p className="mt-0.5">Parsed {formatDate(currentParsedAt)}</p>}
          </div>
        )}
      </div>

      <form onSubmit={onSubmit} className="mt-5 space-y-4">
        <label className="block cursor-pointer rounded-3xl border border-dashed border-silver-400 bg-silver-50/80 px-4 py-6 text-center transition-colors hover:border-ink/40 hover:bg-volt-50/70">
          <input
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="sr-only"
            onChange={onFileChange}
          />
          <span className="mx-auto grid h-11 w-11 place-items-center rounded-2xl bg-white text-ink shadow-sm">
            <UploadCloud className="h-5 w-5" />
          </span>
          <p className="mt-3 text-sm font-semibold text-ink">
            {file ? file.name : cv ? 'Replace CV file' : 'Choose a PDF or DOCX'}
          </p>
          <p className="mt-1 text-xs text-ink-faint">
            {file ? `${Math.max(1, Math.round(file.size / 1024))} KB` : 'Click to browse'}
          </p>
        </label>

        {error && <Alert>{error}</Alert>}
        {success && <Alert tone="success">{success}</Alert>}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button type="submit" loading={loading} disabled={!file && !loading} className="w-full sm:w-auto">
            {cv ? (
              <>
                <RefreshCw className="h-4 w-4" /> Re-upload and parse
              </>
            ) : (
              <>
                <UploadCloud className="h-4 w-4" /> Upload and parse CV
              </>
            )}
          </Button>
          <p className="text-xs text-ink-faint">
            We only extract facts from your CV — never invent experience.
          </p>
        </div>
      </form>

      {summary && cv && (
        <div className="mt-5 border-t border-silver-200 pt-5">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {summary.map((item) => (
              <div key={item.label} className="rounded-2xl bg-silver-100 px-3 py-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">{item.label}</p>
                <p className="mt-1 truncate text-sm font-medium text-ink">{item.value}</p>
              </div>
            ))}
          </div>
          {cv.skills.length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Extracted skills</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {cv.skills.slice(0, 12).map((skill) => (
                  <span
                    key={skill}
                    className="rounded-full border border-silver-200 bg-white px-2.5 py-1 text-xs text-ink-soft"
                  >
                    {skill}
                  </span>
                ))}
                {cv.skills.length > 12 && (
                  <span className="px-1 py-1 text-xs text-ink-faint">+{cv.skills.length - 12} more</span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

'use client';

import { Fragment, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import { ArrowLeft, Check, Copy, Download, Eye, Highlighter, Pencil, Save } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { Kit, KitResult } from '@/types/database';

type Tab = 'cv' | 'cover' | 'match' | 'interview';

function asResult(value: unknown): KitResult | null {
  if (!value || typeof value !== 'object') return null;
  const r = value as Record<string, unknown>;
  if (typeof r.tailored_cv !== 'string' || typeof r.cover_letter !== 'string') return null;
  return {
    tailored_cv: stripLegacyMarkers(r.tailored_cv),
    cover_letter: r.cover_letter,
    match_score: typeof r.match_score === 'number' ? r.match_score : 0,
    missing_skills: Array.isArray(r.missing_skills)
      ? r.missing_skills.filter((s): s is string => typeof s === 'string')
      : [],
    matched_skills: Array.isArray(r.matched_skills)
      ? r.matched_skills.filter((s): s is string => typeof s === 'string')
      : [],
    cv_highlights: Array.isArray(r.cv_highlights)
      ? r.cv_highlights
          .filter((h): h is { text: string; reason?: string } => !!h && typeof h === 'object')
          .map((h) => ({
            text: typeof (h as any).text === 'string' ? (h as any).text : '',
            reason: typeof (h as any).reason === 'string' ? (h as any).reason : undefined,
          }))
          .filter((h) => h.text.trim().length > 0)
      : [],
    interview_questions: Array.isArray(r.interview_questions)
      ? r.interview_questions
          .filter((q): q is Record<string, unknown> => !!q && typeof q === 'object')
          .map((q) => ({
            question: typeof q.question === 'string' ? q.question : '',
            answer: typeof q.answer === 'string' ? q.answer : undefined,
            outline: Array.isArray(q.outline)
              ? q.outline.filter((s): s is string => typeof s === 'string')
              : [],
          }))
          .filter((q) => q.question.trim().length > 0)
          .slice(0, 5)
      : [],
  };
}

/** Removes legacy [WEAK]…[/WEAK] wrappers while keeping the text. */
function stripLegacyMarkers(text: string) {
  return text.replace(/\[(?:WEAK|GAP)(?::[^\]]*)?\]([\s\S]*?)\[\/(?:WEAK|GAP)\]/gi, '$1');
}

type CvPart = { text: string; weak: boolean; reason?: string };

function splitByNeedles(
  text: string,
  needles: Array<{ term: string; reason?: string }>,
): CvPart[] {
  if (!needles.length) return [{ text, weak: false }];

  const lower = text.toLowerCase();
  const hits: Array<{ start: number; end: number; reason?: string }> = [];

  for (const needle of needles) {
    const term = needle.term.toLowerCase();
    if (term.length < 2) continue;
    let from = 0;
    while (from < lower.length) {
      const at = lower.indexOf(term, from);
      if (at === -1) break;
      hits.push({ start: at, end: at + term.length, reason: needle.reason });
      from = at + term.length;
    }
  }

  if (!hits.length) return [{ text, weak: false }];

  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: Array<{ start: number; end: number; reason?: string }> = [];
  for (const hit of hits) {
    const prev = merged[merged.length - 1];
    if (prev && hit.start <= prev.end) {
      prev.end = Math.max(prev.end, hit.end);
      prev.reason = prev.reason ?? hit.reason;
    } else {
      merged.push({ ...hit });
    }
  }

  const parts: CvPart[] = [];
  let cursor = 0;
  for (const range of merged) {
    if (range.start > cursor) parts.push({ text: text.slice(cursor, range.start), weak: false });
    parts.push({ text: text.slice(range.start, range.end), weak: true, reason: range.reason });
    cursor = range.end;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), weak: false });
  return parts;
}

const GENERIC_GAP_LABEL =
  /^(?:job )?(?:roles?|experience|education|skill(?:s| level)?|projects?|qualifications?|summary|profile|background)$/i;

function buildNeedles(
  highlights: Array<{ text: string; reason?: string }>,
  skills: string[],
): Array<{ term: string; reason?: string }> {
  // Prefer explicit model highlights; fall back to flagged skill names for older kits.
  const needles: Array<{ term: string; reason?: string }> = highlights.length
    ? highlights.map((item) => ({ term: item.text.trim(), reason: item.reason }))
    : skills.map((skill) => ({ term: skill.trim() }));

  return needles
    .filter(
      (item) =>
        item.term.length > 1 &&
        !GENERIC_GAP_LABEL.test(item.term) &&
        item.term.split(/\s+/).filter(Boolean).length <= 12 &&
        item.term.length <= 120,
    )
    .sort((a, b) => b.term.length - a.term.length)
    .filter((item, index, all) => {
      const key = item.term.toLowerCase();
      return all.findIndex((other) => other.term.toLowerCase() === key) === index;
    });
}

function stripEmphasis(text: string) {
  return text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1');
}

function cleanMarkdown(text: string) {
  return stripEmphasis(text)
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^\s*[-*]\s+/gm, '• ');
}

const GAP_SECTION_START =
  /^(?:#{1,6}\s+|[-*•]\s*)?(?:\*\*?|__?)?\s*(?:gaps? to address|areas? to address|missing skills?|skill gaps?)\b/i;

/**
 * Removes the "Gaps to address" note for exported files only. The preview keeps
 * it so the candidate can still see the honest gaps in the app.
 */
function stripGapSection(text: string): string {
  const lines = text.split(/\r?\n/);
  const kept: string[] = [];
  let mode: 'none' | 'inline' | 'list' = 'none';

  for (const line of lines) {
    const trimmed = line.trim();

    if (mode === 'none') {
      const match = trimmed.match(GAP_SECTION_START);
      if (!match) {
        kept.push(line);
        continue;
      }
      const rest = trimmed
        .slice(match[0].length)
        .replace(/^[\s:–—-]+/, '')
        .replace(/[\s*_]+$/, '')
        .trim();
      // A label alone starts a list; a label with text is a one-line note.
      mode = rest ? 'inline' : 'list';
      continue;
    }

    if (!trimmed) {
      // Blank line ends a one-line note; inside a list, keep skipping blanks.
      if (mode === 'inline') mode = 'none';
      continue;
    }

    if (/^#{1,6}\s/.test(trimmed)) {
      mode = 'none';
      kept.push(line);
      continue;
    }

    if (mode === 'list' && /^\s*[-*•]\s+/.test(line)) continue;

    // First non-list line after the gap block belongs to the next section.
    mode = 'none';
    kept.push(line);
  }

  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Markdown → clean, ATS-friendly plain text for downloaded files. */
function toPlainText(text: string): string {
  return stripGapSection(stripLegacyMarkers(text))
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '- ')
    .trim();
}

function tabAsText(tab: Tab, result: KitResult): string {
  if (tab === 'cv') return result.tailored_cv;
  if (tab === 'cover') return result.cover_letter;
  if (tab === 'match') {
    return `Match score: ${result.match_score}/100\n\nMatched:\n${result.matched_skills.map((s) => `- ${s}`).join('\n')}\n\nMissing:\n${result.missing_skills.map((s) => `- ${s}`).join('\n')}`;
  }
  return result.interview_questions
    .map((q, i) => {
      const answer = q.answer?.trim() || q.outline.map((o) => `- ${o}`).join('\n');
      const points =
        q.answer?.trim() && q.outline.length
          ? `\n\nKey points:\n${q.outline.map((o) => `- ${o}`).join('\n')}`
          : '';
      return `${i + 1}. ${q.question}\n${answer}${points}`;
    })
    .join('\n\n');
}

function downloadSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'hirekit'
  );
}

function downloadFileName(tab: Tab, title: string, extension: 'txt' | 'docx' = 'txt'): string {
  const suffix =
    tab === 'cv'
      ? 'cv'
      : tab === 'cover'
        ? 'cover-letter'
        : tab === 'match'
          ? 'match-score'
          : 'interview-prep';
  return `${downloadSlug(title)}-${suffix}.${extension}`;
}

type DocRun = { text: string; bold?: boolean; italics?: boolean; color?: string; size?: number; font?: string };

function parseInlineRuns(text: string): DocRun[] {
  const runs: DocRun[] = [];
  const tokens = text.split(/(\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|_[^_\n]+_|\`[^\`]+\`)/g).filter(Boolean);
  for (const token of tokens) {
    if (token.startsWith('**') && token.endsWith('**')) {
      runs.push({ text: token.slice(2, -2), bold: true });
    } else if (token.startsWith('__') && token.endsWith('__')) {
      runs.push({ text: token.slice(2, -2), bold: true });
    } else if ((token.startsWith('*') && token.endsWith('*')) || (token.startsWith('_') && token.endsWith('_'))) {
      runs.push({ text: token.slice(1, -1), italics: true });
    } else if (token.startsWith('`') && token.endsWith('`')) {
      runs.push({ text: token.slice(1, -1), font: 'Consolas' });
    } else {
      runs.push({ text: token });
    }
  }
  return runs.length ? runs : [{ text }];
}

function toDocParagraphs(
  text: string,
  opts: { font: string; size: number; color: string; accent: string },
): Paragraph[] {
  const blocks = parseCvDocument(stripGapSection(stripLegacyMarkers(text)));
  const paragraphs: Paragraph[] = [];

  const pushRuns = (runs: DocRun[], spacing?: { before?: number; after?: number; line?: number }) => {
    paragraphs.push(
      new Paragraph({
        spacing: { after: 120, line: 276, ...(spacing ?? {}) },
        children: runs.map(
          (r) =>
            new TextRun({
              text: r.text,
              font: r.font ?? opts.font,
              size: r.size ?? opts.size,
              color: r.color ?? opts.color,
              bold: r.bold,
              italics: r.italics,
            }),
        ),
      }),
    );
  };

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (block.type === 'heading') {
      const level = Math.min(block.level, 3);
      const isName = i === 0 && level === 1;
      const isSection = level === 2;
      const run: DocRun = {
        text: cleanMarkdown(block.text),
        bold: true,
        size: isName ? 36 : level === 1 ? 30 : level === 2 ? 24 : 22,
        color: opts.color,
      };
      paragraphs.push(
        new Paragraph({
          heading: level === 1 ? HeadingLevel.HEADING_1 : level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3,
          spacing: { before: isName ? 0 : 200, after: isSection ? 80 : 120, line: 276 },
          border: isSection
            ? { bottom: { color: opts.accent, size: 10, space: 6, style: BorderStyle.SINGLE } }
            : undefined,
          children: [
            new TextRun({
              text: run.text,
              bold: true,
              font: opts.font,
              size: run.size,
              color: run.color,
              allCaps: isSection,
              characterSpacing: isSection ? 20 : undefined,
            }),
          ],
        }),
      );
      continue;
    }

    if (block.type === 'list') {
      block.items.forEach((item, idx) => {
        paragraphs.push(
          new Paragraph({
            spacing: { after: 60, line: 276 },
            ...(block.ordered
              ? { numbering: { reference: 'cv-numbered', level: 0 } }
              : { bullet: { level: 0 } }),
            children: parseInlineRuns(item).map(
              (r) =>
                new TextRun({
                  text: r.text,
                  font: r.font ?? opts.font,
                  size: r.size ?? opts.size,
                  color: r.color ?? opts.color,
                  bold: r.bold,
                  italics: r.italics,
                }),
            ),
          }),
        );
        if (block.ordered && idx === block.items.length - 1) {
          // spacing after list handled by paragraph spacing
        }
      });
      continue;
    }

    // paragraph (may contain line breaks)
    const lines = block.text.split('\n');
    lines.forEach((line, li) => {
      pushRuns(parseInlineRuns(line), li > 0 ? { after: 40, line: 276 } : undefined);
    });
  }

  return paragraphs.length
    ? paragraphs
    : [new Paragraph({ children: [new TextRun({ text: '', font: opts.font, size: opts.size })] })];
}

async function downloadDocx(text: string, fileName: string) {
  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font: 'Calibri', size: 22, color: '14150F' },
          paragraph: { spacing: { line: 276 } },
        },
      },
    },
    numbering: {
      config: [
        {
          reference: 'cv-numbered',
          levels: [
            {
              level: 0,
              format: 'decimal',
              text: '%1.',
              alignment: AlignmentType.START,
              style: { paragraph: { indent: { left: 720, hanging: 360 } } },
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: { page: { margin: { top: 1080, right: 1080, bottom: 1080, left: 1080 } } },
        children: toDocParagraphs(text, { font: 'Calibri', size: 22, color: '14150F', accent: 'C2E800' }),
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function renderEmphasis(text: string, keyPrefix: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`)/g);
  return tokens.filter(Boolean).map((token, i) => {
    if (token.startsWith('**') && token.endsWith('**')) {
      return (
        <strong key={`${keyPrefix}-b${i}`} className="font-semibold text-ink">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('__') && token.endsWith('__')) {
      return (
        <strong key={`${keyPrefix}-u${i}`} className="font-semibold text-ink">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('`') && token.endsWith('`')) {
      return (
        <code key={`${keyPrefix}-c${i}`} className="rounded bg-silver-100 px-1 py-0.5 text-[0.9em]">
          {token.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={`${keyPrefix}-t${i}`}>{token}</Fragment>;
  });
}

function renderInline(
  text: string,
  needles: Array<{ term: string; reason?: string }>,
  keyPrefix: string,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  splitByNeedles(text, needles).forEach((part, i) => {
    if (part.weak) {
      nodes.push(
        <mark
          key={`${keyPrefix}-m${i}`}
          className="rounded-md bg-volt-200 px-1 py-0.5 text-ink box-decoration-clone"
          title={part.reason ?? 'Weak or missing for this role'}
        >
          {stripEmphasis(part.text)}
        </mark>,
      );
      return;
    }
    nodes.push(...renderEmphasis(part.text, `${keyPrefix}-${i}`));
  });
  return nodes;
}

type CvBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] };

function parseCvDocument(rawText: string): CvBlock[] {
  const lines = stripLegacyMarkers(rawText).split(/\r?\n/);
  const blocks: CvBlock[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push({ type: 'paragraph', text: paragraph.join('\n') });
    paragraph = [];
  };
  const flushList = () => {
    if (!list) return;
    blocks.push({ type: 'list', ordered: list.ordered, items: list.items });
    list = null;
  };
  const flush = () => {
    flushParagraph();
    flushList();
  };

  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+$/, '');
    if (!line.trim()) {
      flush();
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      flush();
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2].trim() });
      continue;
    }

    // Older kits sometimes use bare uppercase section labels instead of markdown headings.
    const plain = line.trim();
    if (
      plain.length <= 32 &&
      /^[A-Z][A-Z\s&/().,·—-]*$/.test(plain) &&
      /[A-Z]/.test(plain) &&
      plain === plain.toUpperCase()
    ) {
      flush();
      blocks.push({ type: 'heading', level: 2, text: plain });
      continue;
    }

    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    if (bullet) {
      flushParagraph();
      if (!list || list.ordered) {
        flushList();
        list = { ordered: false, items: [] };
      }
      list.items.push(bullet[1].trim());
      continue;
    }

    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (numbered) {
      flushParagraph();
      if (!list || !list.ordered) {
        flushList();
        list = { ordered: true, items: [] };
      }
      list.items.push(numbered[1].trim());
      continue;
    }

    flushList();
    paragraph.push(line.trim());
  }

  flush();
  return blocks;
}

function renderCvBlock(
  block: CvBlock,
  index: number,
  needles: Array<{ term: string; reason?: string }>,
): ReactNode {
  if (block.type === 'heading') {
    const className =
      block.level === 1
        ? 'text-2xl font-bold tracking-[-0.02em] text-ink'
        : block.level === 2
          ? 'mt-5 border-b border-silver-200 pb-1.5 text-lg font-bold uppercase tracking-[0.04em] text-ink'
          : block.level === 3
            ? 'mt-4 text-base font-bold text-ink'
            : 'mt-3 text-sm font-bold text-ink';
    const Tag = (`h${Math.min(block.level, 4)}` as unknown) as 'h1';
    return (
      <Tag key={`h-${index}`} className={className}>
        {cleanMarkdown(block.text)}
      </Tag>
    );
  }

  if (block.type === 'list') {
    if (block.ordered) {
      return (
        <ol
          key={`ol-${index}`}
          className="mt-1.5 list-decimal space-y-1.5 pl-5 text-[15px] leading-7 text-ink marker:font-semibold marker:text-volt-700"
        >
          {block.items.map((item, i) => (
            <li key={`oli-${index}-${i}`}>{renderInline(item, needles, `oli-${index}-${i}`)}</li>
          ))}
        </ol>
      );
    }
    return (
      <ul key={`ul-${index}`} className="mt-1.5 space-y-1.5">
        {block.items.map((item, i) => (
          <li key={`uli-${index}-${i}`} className="flex gap-2.5 text-[15px] leading-7 text-ink">
            <span
              className="mt-[0.62em] h-1.5 w-1.5 shrink-0 rounded-full bg-volt-500"
              aria-hidden="true"
            />
            <span className="min-w-0">{renderInline(item, needles, `uli-${index}-${i}`)}</span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <p key={`p-${index}`} className="whitespace-pre-line text-[15px] leading-7 text-ink">
      {renderInline(block.text, needles, `p-${index}`)}
    </p>
  );
}

export function KitView({ kit }: { kit: Kit }) {
  const initial = useMemo(() => asResult(kit.result), [kit.result]);
  const [tab, setTab] = useState<Tab>('cv');
  const [result, setResult] = useState<KitResult>(initial as KitResult);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [editingCv, setEditingCv] = useState(false);

  const cvNeedles = useMemo(
    () => buildNeedles(result?.cv_highlights ?? [], result?.missing_skills ?? []),
    [result?.cv_highlights, result?.missing_skills],
  );

  const cvBlocks = useMemo(() => parseCvDocument(result?.tailored_cv ?? ''), [result?.tailored_cv]);

  const cvWordCount = useMemo(
    () => (result?.tailored_cv ?? '').trim().split(/\s+/).filter(Boolean).length,
    [result?.tailored_cv],
  );

  if (!result) {
    return <Alert>This kit does not have a valid result yet.</Alert>;
  }

  async function copyCurrent() {
    await navigator.clipboard.writeText(tabAsText(tab, result));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function downloadCurrent() {
    // The gap note stays visible in the app but is omitted from exported files.
    const raw = tabAsText(tab, result);
    if (tab === 'cv') {
      await downloadDocx(raw, downloadFileName(tab, kit.title, 'docx'));
      return;
    }
    const text = toPlainText(raw);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = downloadFileName(tab, kit.title, 'txt');
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const cvLower = result.tailored_cv.toLowerCase();
      const payload: KitResult = {
        ...result,
        cv_highlights: (result.cv_highlights ?? []).filter((highlight) =>
          cvLower.includes(highlight.text.toLowerCase()),
        ),
      };
      const res = await fetch(`/api/kits/${kit.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ result: payload }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not save changes.');
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save changes.');
    } finally {
      setSaving(false);
    }
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'cv', label: 'Tailored CV' },
    { id: 'cover', label: 'Cover letter' },
    { id: 'match', label: 'Match score' },
    { id: 'interview', label: 'Interview prep' },
  ];

  return (
    <div className="animate-fade-in space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-sm text-ink-soft transition-colors hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" /> Back to dashboard
          </Link>
          <h1 className="mt-3 text-balance text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">
            {kit.title}
          </h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-soft">
            <span className="capitalize">{kit.tone} tone</span>
            <span className="text-silver-400">·</span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-volt-100 px-2.5 py-0.5 text-xs font-semibold text-volt-900">
              Match {result.match_score}/100
            </span>
          </p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          <Button variant="outline" onClick={copyCurrent} type="button" className="sm:flex-none">
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
          <Button
            variant="outline"
            onClick={() => { void downloadCurrent(); }}
            type="button"
            className="sm:flex-none"
            title={tab === 'cv' ? 'Download as Word (.docx)' : 'Download as text (.txt)'}
          >
            <Download className="h-4 w-4" /> {tab === 'cv' ? 'Download CV' : 'Download'}
          </Button>
          <Button
            onClick={save}
            loading={saving}
            type="button"
            className="col-span-2 sm:col-span-1 sm:flex-none"
          >
            <Save className="h-4 w-4" /> {saved ? 'Saved' : 'Save edits'}
          </Button>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      <div className="no-scrollbar flex gap-1 overflow-x-auto rounded-full bg-silver-100 p-1 text-sm">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-2 font-medium transition-colors ${
              tab === t.id ? 'bg-ink text-white shadow-sm' : 'text-ink-soft hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="card p-4 sm:p-6">
        {tab === 'cv' && (
          <div>
            <div className="flex flex-col gap-4 border-b border-silver-200 pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
                    Tailored CV
                  </p>
                  <span className="pill bg-silver-100 text-[10px] text-ink-faint">
                    {cvWordCount} words
                  </span>
                </div>
                <p className="mt-1.5 max-w-xl text-sm text-ink-soft">
                  {editingCv
                    ? 'Edit freely — nothing changes until you press Save edits.'
                    : 'Accent highlights mark skills or gaps the job asked for that are weak in this CV. Download exports the CV as a Word document.'}
                </p>
              </div>

              <div className="inline-flex shrink-0 rounded-full bg-silver-100 p-1">
                <button
                  type="button"
                  onClick={() => setEditingCv(false)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition-colors ${
                    !editingCv ? 'bg-white text-ink shadow-sm' : 'text-ink-soft hover:text-ink'
                  }`}
                  aria-pressed={!editingCv}
                >
                  <Eye className="h-4 w-4" /> Preview
                </button>
                <button
                  type="button"
                  onClick={() => setEditingCv(true)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition-colors ${
                    editingCv ? 'bg-ink text-white shadow-sm' : 'text-ink-soft hover:text-ink'
                  }`}
                  aria-pressed={editingCv}
                >
                  <Pencil className="h-4 w-4" /> Edit CV
                </button>
              </div>
            </div>

            {result.missing_skills.length > 0 && (
              <div className="mt-4 rounded-2xl border border-volt-200 bg-volt-50/80 px-3.5 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-volt-300 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-ink">
                    <Highlighter className="h-3.5 w-3.5" /> Highlighted gaps
                  </span>
                  <span className="text-xs font-medium text-ink-soft">
                    {result.missing_skills.length} area
                    {result.missing_skills.length === 1 ? '' : 's'} the role asks for
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {result.missing_skills.slice(0, 8).map((skill) => (
                    <span
                      key={skill}
                      className="rounded-full border border-volt-300 bg-white/70 px-2.5 py-1 text-[11px] font-semibold text-volt-900"
                    >
                      {skill}
                    </span>
                  ))}
                  {result.missing_skills.length > 8 && (
                    <span className="rounded-full px-2.5 py-1 text-[11px] font-medium text-ink-faint">
                      +{result.missing_skills.length - 8} more
                    </span>
                  )}
                </div>
              </div>
            )}

            {editingCv ? (
              <div className="mt-4">
                <textarea
                  value={result.tailored_cv}
                  onChange={(e) => setResult({ ...result, tailored_cv: e.target.value })}
                  rows={24}
                  spellCheck
                  className="w-full resize-y rounded-2xl border border-silver-300 bg-white px-4 py-3.5 font-sans text-[15px] leading-7 text-ink shadow-inner focus:border-ink focus:outline-none focus:ring-2 focus:ring-volt-200"
                />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-faint">
                  <span>Tip: keep bullets short and start with an action verb.</span>
                  <span className="tabular-nums">{cvWordCount} words</span>
                </div>
              </div>
            ) : (
              <div className="mt-4 max-h-[70vh] overflow-auto rounded-2xl border border-silver-200 bg-white px-4 py-5 sm:px-6">
                <div className="space-y-1.5 break-words font-sans text-[15px] leading-7 text-ink">
                  {cvBlocks.map((block, i) => renderCvBlock(block, i, cvNeedles))}
                </div>
              </div>
            )}

            {!editingCv && (
              <p className="mt-3 flex items-center gap-2 text-xs text-ink-faint">
                <span className="inline-block h-3 w-4 rounded bg-volt-200" aria-hidden="true" />
                Highlighted text is a gap, not invented experience.
              </p>
            )}
          </div>
        )}

        {tab === 'cover' && (
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
              Cover letter (editable)
            </p>
            <textarea
              value={result.cover_letter}
              onChange={(e) => setResult({ ...result, cover_letter: e.target.value })}
              rows={20}
              className="w-full rounded-2xl border border-silver-300 bg-white px-4 py-3 font-sans text-sm leading-7 text-ink focus:border-ink focus:outline-none focus:ring-2 focus:ring-volt-200"
            />
          </div>
        )}

        {tab === 'match' && (
          <div className="space-y-6">
            <div className="rounded-3xl bg-ink p-5 text-white sm:p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/50">
                Match score
              </p>
              <div className="mt-2 flex items-end gap-2">
                <p className="text-5xl font-semibold tracking-tight text-volt-300">
                  {result.match_score}
                </p>
                <p className="pb-1.5 text-sm text-white/50">/ 100</p>
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-volt-300"
                  style={{ width: `${result.match_score}%` }}
                />
              </div>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <p className="text-sm font-semibold text-ink">Matched skills / signals</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {result.matched_skills.length ? (
                    result.matched_skills.map((s) => (
                      <span
                        key={s}
                        className="rounded-full border border-silver-200 bg-silver-100 px-2.5 py-1 text-xs text-ink-soft"
                      >
                        {s}
                      </span>
                    ))
                  ) : (
                    <p className="text-sm text-ink-faint">None detected.</p>
                  )}
                </div>
              </div>
              <div>
                <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <span className="h-1.5 w-1.5 rounded-full bg-volt-400" />
                  Missing / gap areas
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {result.missing_skills.length ? (
                    result.missing_skills.map((s) => (
                      <span
                        key={s}
                        className="rounded-full border border-volt-300 bg-volt-100 px-2.5 py-1 text-xs font-semibold text-volt-900"
                      >
                        {s}
                      </span>
                    ))
                  ) : (
                    <p className="text-sm text-ink-faint">No major gaps flagged.</p>
                  )}
                </div>
              </div>
            </div>
            <Alert tone="info">Gaps are flagged honestly. HireKit does not invent experience to fill them.</Alert>
          </div>
        )}

        {tab === 'interview' && (
          <div className="space-y-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
                Likely interview questions
              </p>
              <p className="mt-1 text-sm text-ink-soft">
                Full answers written in your voice from your CV. Edit any answer before you practise.
              </p>
            </div>
            {result.interview_questions.map((q, idx) => {
              const hasFullAnswer = Boolean(q.answer?.trim());
              const answerText = q.answer ?? q.outline.join(' ');
              const answerWords = answerText.trim().split(/\s+/).filter(Boolean).length;

              return (
                <div
                  key={idx}
                  className="rounded-2xl border border-silver-200 bg-silver-50/40 p-4 sm:p-5"
                >
                  <div className="flex gap-3">
                    <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-volt-300 text-[11px] font-bold tabular-nums text-ink">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <p className="text-sm font-semibold leading-6 text-ink">{q.question}</p>
                  </div>

                  <div className="mt-4">
                    <div className="flex items-center justify-between gap-3">
                      <label
                        htmlFor={`answer-${idx}`}
                        className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-faint"
                      >
                        Your answer
                      </label>
                      <span className="text-[11px] tabular-nums text-ink-faint">
                        {answerWords} words
                      </span>
                    </div>
                    <textarea
                      id={`answer-${idx}`}
                      value={answerText}
                      onChange={(e) => {
                        const next = [...result.interview_questions];
                        next[idx] = { ...next[idx], answer: e.target.value };
                        setResult({ ...result, interview_questions: next });
                      }}
                      rows={6}
                      className="mt-2 w-full rounded-xl border border-silver-300 bg-white px-3.5 py-3 font-sans text-sm leading-7 text-ink focus:border-ink focus:outline-none focus:ring-2 focus:ring-volt-200"
                    />
                  </div>

                  {q.outline.length > 0 && (
                    <div className="mt-3">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
                        Key points
                      </p>
                      <ul className="mt-1.5 flex flex-wrap gap-1.5">
                        {q.outline.map((point, pointIdx) => (
                          <li
                            key={`${idx}-${pointIdx}`}
                            className="rounded-full border border-silver-200 bg-white px-2.5 py-1 text-[11px] font-medium text-ink-soft"
                          >
                            {point}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {!hasFullAnswer && (
                    <p className="mt-3 rounded-xl bg-volt-50 px-3 py-2 text-xs text-volt-900">
                      This older kit only has key points. Generate a new kit to get a full, natural
                      answer.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

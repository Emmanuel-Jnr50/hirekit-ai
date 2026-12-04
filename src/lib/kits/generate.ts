import 'server-only';

import { z } from 'zod';
import { AIConfigError, generateStructuredJSON } from '@/lib/ai/provider';
import type { KitResult, ParsedCV } from '@/types/database';

export class KitGenerationError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = 'KitGenerationError';
    this.status = status;
  }
}

const KitResultSchema = z.object({
  tailored_cv: z.string().min(1),
  cover_letter: z.string().min(1),
  match_score: z.number().int().min(0).max(100),
  missing_skills: z.array(z.string()).default([]),
  matched_skills: z.array(z.string()).default([]),
  cv_highlights: z
    .array(
      z.object({
        text: z.string().min(1),
        reason: z.string().optional(),
      }),
    )
    .default([]),
  interview_questions: z
    .array(
      z.object({
        question: z.string().min(1),
        answer: z.string().optional(),
        outline: z.array(z.string()).default([]),
      }),
    )
    .min(1)
    .max(10),
});

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // fall through
  }
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return JSON.parse(fenced[1].trim());
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start !== -1 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
  throw new KitGenerationError('Could not parse AI response.', 502);
}

const SYSTEM_PROMPT = `You are HireKit, an expert job-application assistant.
Return ONLY valid JSON.

Critical rules:
- NEVER fabricate experience, employers, titles, dates, degrees, certifications, metrics, or tools not present in the candidate CV.
- If the job asks for something missing from the CV, do NOT invent it. Put it in missing_skills and/or mention the gap honestly in cover_letter/interview outlines.
- You may rewrite, reorder, and emphasize existing CV facts for relevance. You may infer likely soft skills only when strongly supported by CV evidence; otherwise omit.
- Tailor to the job description keywords naturally.
- If a gap matters, add a short "Gaps to address" line in tailored_cv naming ONLY specific missing requirements from the job (e.g. a named tool, a domain of experience, an incomplete degree, a certification). Never use generic labels such as "experience", "education", "skills" or "projects" as the gap itself.
- In cv_highlights, list 3–6 SHORT phrases copied verbatim from tailored_cv that pinpoint a real mismatch: a missing tool/technology, a missing type of experience, an unfinished qualification, or a missing certification. Each phrase should be 2–8 words, not a whole sentence, and its reason must name the specific job requirement that is missing. Never wrap text in markers.
- Write interview answers as natural, first-person spoken answers (90–150 words each), not bullet lists. Mirror the vocabulary, seniority, and level of formality in the candidate CV. Use plain language and contractions where they sound natural. Ground every detail in the CV (employers, projects, tools, real outcomes). If a question touches a gap, answer honestly without inventing experience.
- Keep output professional, specific, and concise.

Output shape:
{
  "tailored_cv": string, // markdown
  "cover_letter": string, // markdown/plain text
  "match_score": number, // 0-100 integer
  "missing_skills": string[],
  "matched_skills": string[],
  "cv_highlights": [{"text": string, "reason": string}], // short exact phrases copied from tailored_cv
  "interview_questions": [
    {"question": string, "answer": string, "outline": string[]}
  ] // exactly 5
}`;

export async function generateKitResult({
  cv,
  jobDescription,
  tone,
}: {
  cv: ParsedCV;
  jobDescription: string;
  tone: 'formal' | 'friendly' | 'confident';
}): Promise<KitResult> {
  const prompt = `Create a job application kit using ONLY the candidate CV facts below.

Tone for cover letter: ${tone}

Return JSON with exactly this shape:
{
  "tailored_cv": "markdown CV tailored to job; include clear sections; rewrite bullets for impact but no invented facts; if a gap matters, add a short 'Gaps to address' note naming only specific missing requirements",
  "cover_letter": "cover letter in selected tone; honest and specific; no fabricated experience",
  "match_score": 0,
  "missing_skills": ["..."],
  "matched_skills": ["..."],
  "cv_highlights": [{"text": "short exact phrase copied from tailored_cv", "reason": "the specific job requirement missing here"}], // max 6, only real gaps
  "interview_questions": [
    {
      "question": "likely interviewer question",
      "answer": "natural first-person answer, 90-150 words, using specific CV facts and matching the candidate's style",
      "outline": ["short key point", "another key point"]
    }
  ] // exactly 5 items
}

Candidate CV (structured, source of truth):
<cv_json>
${JSON.stringify(cv)}
</cv_json>

Job description:
<job_description>
${jobDescription}
</job_description>`;

  let text: string;
  try {
    text = await generateStructuredJSON({ system: SYSTEM_PROMPT, prompt, maxTokens: 6000 });
  } catch (err) {
    if (err instanceof AIConfigError) throw err;
    throw err;
  }

  let parsed: unknown;
  try {
    parsed = extractJsonObject(text);
  } catch (err) {
    if (err instanceof KitGenerationError) throw err;
    throw new KitGenerationError('Could not parse AI response.', 502);
  }

  const result = KitResultSchema.safeParse(parsed);
  if (!result.success) {
    console.error('Kit schema validation failed', result.error.flatten());
    throw new KitGenerationError('AI returned an unexpected format. Please try again.', 502);
  }

  // Normalize score and dedupe skills
  const data = result.data;
  const uniq = (arr: string[]) => [...new Set(arr.map((s) => s.trim()).filter(Boolean))].slice(0, 30);
  const cvLower = data.tailored_cv.toLowerCase();
  const seenHighlights = new Set<string>();
  // Generic section names are not useful highlights — only concrete mismatches are.
  const genericLabel =
    /^(?:job )?(?:roles?|experience|education|skill(?:s| level)?|projects?|qualifications?|summary|profile|background)$/i;
  const cv_highlights = data.cv_highlights
    .map((h) => ({ text: h.text.trim(), reason: h.reason?.trim() }))
    .filter((h) => {
      const key = h.text.toLowerCase();
      const words = h.text.split(/\s+/).filter(Boolean).length;
      if (
        !h.text ||
        genericLabel.test(h.text) ||
        words > 12 ||
        h.text.length > 120 ||
        seenHighlights.has(key) ||
        !cvLower.includes(key)
      ) {
        return false;
      }
      seenHighlights.add(key);
      return true;
    })
    .slice(0, 6)
    .map((h) => ({
      text: h.text,
      reason: h.reason ? h.reason.slice(0, 140) : undefined,
    }));

  return {
    ...data,
    match_score: Math.max(0, Math.min(100, Math.round(data.match_score))),
    missing_skills: uniq(data.missing_skills),
    matched_skills: uniq(data.matched_skills),
    cv_highlights,
    interview_questions: data.interview_questions.slice(0, 5).map((q) => ({
      question: q.question.trim(),
      answer: q.answer?.trim() || undefined,
      outline: q.outline.map((point) => point.trim()).filter(Boolean),
    })),
  };
}

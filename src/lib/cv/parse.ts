import 'server-only';

import { z } from 'zod';
import { generateStructuredJSON } from '@/lib/ai/provider';
import type { ParsedCV } from '@/types/database';
import { CVExtractionError } from './extract-text';

const ParsedCVSchema = z.object({
  full_name: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  location: z.string().nullable(),
  summary: z.string().nullable(),
  skills: z.array(z.string()).default([]),
  experience: z
    .array(
      z.object({
        company: z.string().default(''),
        title: z.string().default(''),
        start_date: z.string().nullable(),
        end_date: z.string().nullable(),
        bullets: z.array(z.string()).default([]),
      }),
    )
    .default([]),
  education: z
    .array(
      z.object({
        school: z.string().default(''),
        degree: z.string().nullable(),
        start_date: z.string().nullable(),
        end_date: z.string().nullable(),
      }),
    )
    .default([]),
  projects: z
    .array(
      z.object({
        name: z.string().default(''),
        description: z.string().nullable(),
        link: z.string().nullable(),
      }),
    )
    .default([]),
  certifications: z.array(z.string()).default([]),
  languages: z.array(z.string()).default([]),
});

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // Try to recover from accidental prose/fences.
  }

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    return JSON.parse(fenced[1].trim());
  }

  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start !== -1 && end > start) {
    return JSON.parse(trimmed.slice(start, end + 1));
  }

  throw new CVExtractionError('Could not parse CV data from the AI response.', 502);
}

const SYSTEM_PROMPT = `You extract CV/resume content into structured JSON.
Rules:
- Return ONLY valid JSON. No markdown, no explanation.
- Do not invent facts, employers, dates, skills, certifications, or education.
- If a field is missing or unclear, use null (or an empty array for list fields).
- Preserve the candidate's meaning; lightly clean whitespace.
- Dates should be concise strings as they appear (e.g. "2021-06", "Jun 2021", "Present") or null.
- Bullets should be clear, factual bullet strings from the CV.
- skills should be individual skills/technologies, deduplicated where obvious.`;

export async function parseCVTextToStructuredData(cvText: string): Promise<ParsedCV> {
  const prompt = `Extract this CV into JSON with this exact shape:
{
  "full_name": string|null,
  "email": string|null,
  "phone": string|null,
  "location": string|null,
  "summary": string|null,
  "skills": string[],
  "experience": [{"company": string, "title": string, "start_date": string|null, "end_date": string|null, "bullets": string[]}],
  "education": [{"school": string, "degree": string|null, "start_date": string|null, "end_date": string|null}],
  "projects": [{"name": string, "description": string|null, "link": string|null}],
  "certifications": string[],
  "languages": string[]
}

CV text:
<cv>
${cvText}
</cv>`;

  let text: string;
  try {
    text = await generateStructuredJSON({ system: SYSTEM_PROMPT, prompt, maxTokens: 2500 });
  } catch (err) {
    if (err instanceof CVExtractionError) throw err;
    throw err;
  }

  let parsed: unknown;
  try {
    parsed = extractJsonObject(text);
  } catch (err) {
    if (err instanceof CVExtractionError) throw err;
    throw new CVExtractionError('Could not parse CV data from the AI response.', 502);
  }

  const result = ParsedCVSchema.safeParse(parsed);
  if (!result.success) {
    throw new CVExtractionError('AI returned CV data in an unexpected format. Please try again.', 502);
  }

  return result.data as ParsedCV;
}

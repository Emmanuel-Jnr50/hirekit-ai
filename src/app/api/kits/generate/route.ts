import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ANALYTICS_EVENTS } from '@/lib/analytics/events';
import { captureServerEvent } from '@/lib/analytics/server';
import { AIConfigError } from '@/lib/ai/provider';
import { fetchJobDescriptionFromUrl, JobFetchError } from '@/lib/job/fetch-job';
import { generateKitResult, KitGenerationError } from '@/lib/kits/generate';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import type { Json, ParsedCV } from '@/types/database';

export const runtime = 'nodejs';
// AI generation can take ~30-60s; Vercel defaults are lower on some plans.
export const maxDuration = 60;

const BodySchema = z
  .object({
    jobUrl: z.string().trim().max(2000).optional().nullable(),
    jobDescription: z.string().trim().max(30_000).optional().nullable(),
    tone: z.enum(['formal', 'friendly', 'confident']).default('formal'),
    source: z.enum(['url', 'paste']).optional(),
  })
  .refine((v) => Boolean(v.jobUrl) || Boolean(v.jobDescription), {
    message: 'Provide a job URL or paste a job description.',
    path: ['jobDescription'],
  });

const TITLE_LABELS = /^(job title|title|position|role|company|location|employment type|salary)\s*:/i;
const BAD_TITLE = /^(apply|home|jobs?|careers?|search|log in|sign in|menu)$/i;

function cleanTitleLine(line: string): string | null {
  const value = line
    .replace(/^job title\s*:\s*/i, '')
    .replace(/^[#>*\-•\s]+/, '')
    .trim();
  if (value.length < 3 || value.length > 120) return null;
  if (TITLE_LABELS.test(value) || BAD_TITLE.test(value)) return null;
  return value;
}

function titleFromJob(text: string, jobTitle?: string | null, company?: string | null): string {
  const explicit = jobTitle?.trim() || text.match(/^job title\s*:\s*(.+)$/im)?.[1]?.trim();
  const role = explicit && explicit.length <= 120 ? explicit : null;
  if (role) {
    const org = company?.trim();
    return (org ? `${role} — ${org}` : role).slice(0, 100);
  }

  const fallback = text
    .split('\n')
    .map((line) => cleanTitleLine(line))
    .find((line): line is string => Boolean(line));
  return (fallback ?? 'Tailored application kit').slice(0, 100);
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const raw = await request.json().catch(() => null);
    const parsedBody = BodySchema.safeParse(raw);
    if (!parsedBody.success) {
      return NextResponse.json(
        { error: parsedBody.error.issues[0]?.message ?? 'Invalid request.' },
        { status: 400 },
      );
    }
    const { tone } = parsedBody.data;
    let { jobUrl, jobDescription } = parsedBody.data;
    let jobTitle: string | null = null;
    let jobCompany: string | null = null;
    let jobLocation: string | null = null;
    let jobPlatform: string | null = null;

    // Rate limit: 10 generations/hour in Stage 3 (paywall comes Stage 4).
    const { data: allowed, error: rateError } = await supabase.rpc('check_rate_limit', {
      p_user_id: user.id,
      p_kind: 'kit_generation',
      p_limit: 10,
      p_window_seconds: 3600,
    });
    if (rateError) {
      console.error('kit_generation rate limit error', rateError);
      return NextResponse.json({ error: 'Could not verify rate limit. Please try again.' }, { status: 500 });
    }
    if (!allowed) {
      return NextResponse.json(
        { error: 'You have hit the generation limit. Please wait a bit before trying again.' },
        { status: 429 },
      );
    }

    // Use the service-role client here: this is trusted server-only code and avoids
    // any RLS/cookie propagation edge case between the upload route and generation route.
    const admin = createAdminClient();
    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('cv_data')
      .eq('id', user.id)
      .maybeSingle();

    if (profileError) {
      console.error('CV lookup failed', profileError);
      return NextResponse.json(
        { error: 'Could not check your saved CV. Please try again.' },
        { status: 500 },
      );
    }

    const cv = profile?.cv_data as ParsedCV | null;
    const usableCV = cv && typeof cv === 'object' && Object.keys(cv).length > 0;
    if (!usableCV) {
      console.error('No saved CV found for generation', {
        userId: user.id,
        profileExists: Boolean(profile),
        hasCvData: Boolean(profile?.cv_data),
      });
      return NextResponse.json(
        { error: 'Upload your CV first so we can tailor it to the job.', code: 'CV_REQUIRED' },
        { status: 400 },
      );
    }

    let source: 'url' | 'paste' =
      parsedBody.data.source ?? (jobDescription ? 'paste' : 'url');
    let resolvedUrl: string | null = jobUrl ?? null;

    if (!jobDescription && jobUrl) {
      try {
        const fetched = await fetchJobDescriptionFromUrl(jobUrl);
        jobDescription = fetched.text;
        resolvedUrl = fetched.url;
        jobTitle = fetched.title ?? null;
        jobCompany = fetched.company ?? null;
        jobLocation = fetched.location ?? null;
        jobPlatform = fetched.platform;
        source = 'url';
      } catch (err) {
        if (err instanceof JobFetchError) {
          return NextResponse.json(
            {
              error: err.message,
              code: 'JOB_FETCH_FAILED',
              askForPaste: true,
            },
            { status: 422 },
          );
        }
        throw err;
      }
    }

    const finalJobDescription = jobDescription?.trim();
    if (!finalJobDescription || finalJobDescription.length < 80) {
      return NextResponse.json(
        { error: 'Please provide a more detailed job description (at least a few sentences).' },
        { status: 400 },
      );
    }

    // When the client already fetched the link, recover the header we embed in the text.
    jobTitle ??= finalJobDescription.match(/^Job title\s*:\s*(.+)$/im)?.[1]?.trim() ?? null;
    jobCompany ??= finalJobDescription.match(/^Company\s*:\s*(.+)$/im)?.[1]?.trim() ?? null;
    jobLocation ??= finalJobDescription.match(/^Location\s*:\s*(.+)$/im)?.[1]?.trim() ?? null;

    const result = await generateKitResult({ cv, jobDescription: finalJobDescription, tone });
    const title = titleFromJob(finalJobDescription, jobTitle, jobCompany);

    const { data: kit, error: insertError } = await supabase
      .from('kits')
      .insert({
        user_id: user.id,
        title,
        job_url: resolvedUrl,
        job_description: finalJobDescription,
        source,
        tone,
        status: 'completed',
        cv_snapshot: cv as unknown as Json,
        result: result as unknown as Json,
        match_score: result.match_score,
        missing_skills: result.missing_skills,
      })
      .select('id')
      .single();

    if (insertError || !kit) {
      console.error('Kit insert failed', insertError);
      return NextResponse.json({ error: 'Could not save your kit. Please try again.' }, { status: 500 });
    }

    await captureServerEvent(user.id, ANALYTICS_EVENTS.kitGenerated, {
      kit_id: kit.id,
      tone,
      source,
      match_score: result.match_score,
      missing_skills_count: result.missing_skills.length,
    });

    return NextResponse.json({
      ok: true,
      kitId: kit.id,
      result,
      title,
      job: {
        title: jobTitle,
        company: jobCompany,
        location: jobLocation,
        platform: jobPlatform,
        url: resolvedUrl,
        source,
      },
    });
  } catch (err) {
    if (err instanceof AIConfigError || err instanceof KitGenerationError) {
      return NextResponse.json({ error: err.message }, { status: err.status || 500 });
    }
    console.error('Kit generation error', err);
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
        ? err.status
        : 500;
    if (status === 503 || status === 429) {
      return NextResponse.json(
        { error: 'The AI service is temporarily busy. Please wait a moment and try again.' },
        { status: 502 },
      );
    }
    return NextResponse.json({ error: 'Could not generate your kit. Please try again.' }, { status: 500 });
  }
}

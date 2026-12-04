import { NextResponse } from 'next/server';
import { fetchJobDescriptionFromUrl, JobFetchError } from '@/lib/job/fetch-job';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
// Link readers and fallbacks can take a while on blocked job boards.
export const maxDuration = 60;

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: allowed, error: rateError } = await supabase.rpc('check_rate_limit', {
    p_user_id: user.id,
    p_kind: 'job_fetch',
    p_limit: 30,
    p_window_seconds: 3600,
  });
  if (rateError) {
    console.error('job_fetch rate limit error', rateError);
    return NextResponse.json({ error: 'Could not verify the request. Please try again.' }, { status: 500 });
  }
  if (!allowed) {
    return NextResponse.json(
      { error: 'Too many job link checks. Please wait a few minutes and try again.' },
      { status: 429 },
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as { url?: string };
    const url = body.url?.trim();
    if (!url) return NextResponse.json({ error: 'Job URL is required.' }, { status: 400 });

    const job = await fetchJobDescriptionFromUrl(url);
    return NextResponse.json({ ok: true, job });
  } catch (err) {
    if (err instanceof JobFetchError) {
      return NextResponse.json(
        { error: err.message, code: err.code, askForPaste: err.code === 'BLOCKED' || err.code === 'NOT_JOB' },
        { status: err.status },
      );
    }
    console.error('Job fetch route error', err);
    return NextResponse.json(
      { error: 'Could not fetch that job link. Please paste the job description instead.', code: 'FETCH_FAILED' },
      { status: 502 },
    );
  }
}

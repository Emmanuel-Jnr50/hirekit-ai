import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ANALYTICS_EVENTS } from '@/lib/analytics/events';
import { captureServerEvent } from '@/lib/analytics/server';
import { createAdminClient, createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const MAX_FEEDBACK_PER_HOUR = 20;

const BodySchema = z.object({
  message: z.string().trim().min(1, 'Please write a short message.').max(4000),
  mood: z.enum(['love', 'ok', 'bug']).optional(),
  page: z.string().trim().max(200).optional(),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const raw = await request.json().catch(() => null);
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Please write a short message.' },
      { status: 400 },
    );
  }

  const { data: allowed, error: rateError } = await supabase.rpc('check_rate_limit', {
    p_user_id: user.id,
    p_kind: 'feedback',
    p_limit: MAX_FEEDBACK_PER_HOUR,
    p_window_seconds: 3600,
  });
  if (rateError) {
    console.error('feedback rate limit error', rateError);
    return NextResponse.json({ error: 'Could not send feedback. Please try again.' }, { status: 500 });
  }
  if (!allowed) {
    return NextResponse.json(
      { error: 'You have sent a lot of feedback already. Please try again later.' },
      { status: 429 },
    );
  }

  const admin = createAdminClient();
  const { error } = await admin.from('feedback').insert({
    user_id: user.id,
    email: user.email ?? null,
    message: parsed.data.message,
    mood: parsed.data.mood ?? null,
    page: parsed.data.page ?? null,
  });

  if (error) {
    console.error('Feedback insert failed', error);
    return NextResponse.json({ error: 'Could not send feedback. Please try again.' }, { status: 500 });
  }

  await captureServerEvent(user.id, ANALYTICS_EVENTS.feedbackSubmitted, {
    mood: parsed.data.mood ?? null,
    page: parsed.data.page ?? null,
    message_length: parsed.data.message.length,
  });

  return NextResponse.json({ ok: true });
}

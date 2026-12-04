import { NextResponse } from 'next/server';
import { recordSignupIfNew } from '@/lib/auth/record-signup';
import { createClient } from '@/lib/supabase/server';

/** Called after an email signup that returns a session immediately. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as { method?: string };

  await recordSignupIfNew(user.id, {
    email: user.email,
    method: body.method === 'google' ? 'google' : 'email',
  });

  return NextResponse.json({ ok: true });
}

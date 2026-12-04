import { NextResponse, type NextRequest } from 'next/server';
import { recordSignupIfNew } from '@/lib/auth/record-signup';
import { getRedirectOrigin, safeNextPath } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';

/** OAuth (Google) code exchange. */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code');
  const next = safeNextPath(searchParams.get('next'));
  const origin = getRedirectOrigin(request);

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        await recordSignupIfNew(user.id, { email: user.email, method: 'google' });
      }
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth`);
}

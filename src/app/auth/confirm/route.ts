import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { recordSignupIfNew } from '@/lib/auth/record-signup';
import { getRedirectOrigin } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';

/** Email confirmation / recovery link target. */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type') as EmailOtpType | null;
  const origin = getRedirectOrigin(request);

  if (!tokenHash || !type) {
    return NextResponse.redirect(`${origin}/login?error=confirm`);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });

  if (error) {
    return NextResponse.redirect(`${origin}/login?error=confirm`);
  }

  if (type === 'signup') {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      await recordSignupIfNew(user.id, { email: user.email, method: 'email' });
    }
  }

  return NextResponse.redirect(`${origin}/dashboard`);
}

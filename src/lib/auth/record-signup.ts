import 'server-only';

import { captureServerEvent } from '@/lib/analytics/server';
import { createClient } from '@/lib/supabase/server';

/**
 * Idempotent signup tracking. The atomic update acts as a one-time claim so
 * email confirmation, OAuth callback and direct signup cannot double-count.
 */
export async function recordSignupIfNew(
  userId: string,
  details: { email?: string | null; method?: 'email' | 'google' } = {},
): Promise<void> {
  const supabase = await createClient();

  const { data } = await supabase
    .from('profiles')
    .update({ signup_event_sent: true })
    .eq('id', userId)
    .eq('signup_event_sent', false)
    .select('id')
    .maybeSingle();

  if (!data) return;

  await captureServerEvent(userId, 'signup', {
    method: details.method ?? 'email',
    ...(details.email ? { email_domain: details.email.split('@')[1] ?? null } : {}),
  });
}

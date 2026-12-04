import 'server-only';

import { PostHog } from 'posthog-node';
import { optionalEnv } from '@/lib/env';
import { isPostHogKey } from '@/lib/analytics/config';

/**
 * Fire-and-forget server analytics. Auth redirects can happen immediately after
 * this call, so we flush/shutdown before returning.
 */
export async function captureServerEvent(
  distinctId: string,
  event: string,
  properties: Record<string, unknown> = {},
): Promise<void> {
  const apiKey = optionalEnv('POSTHOG_API_KEY') ?? optionalEnv('NEXT_PUBLIC_POSTHOG_KEY');
  if (!isPostHogKey(apiKey)) return;

  const client = new PostHog(apiKey, {
    host: optionalEnv('POSTHOG_HOST') ?? optionalEnv('NEXT_PUBLIC_POSTHOG_HOST') ?? 'https://us.i.posthog.com',
    flushAt: 1,
    flushInterval: 0,
  });

  try {
    client.capture({ distinctId, event, properties });
    await client.shutdown();
  } catch {
    // Analytics must never break an auth or payment flow.
  }
}

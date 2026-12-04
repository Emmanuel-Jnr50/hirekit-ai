'use client';

import posthog from 'posthog-js';
import { isPostHogKey } from '@/lib/analytics/config';

/** Client-side event helper. No-op when PostHog is not configured. */
export function trackEvent(event: string, properties: Record<string, unknown> = {}) {
  if (typeof window === 'undefined' || !isPostHogKey(process.env.NEXT_PUBLIC_POSTHOG_KEY)) return;
  posthog.capture(event, properties);
}

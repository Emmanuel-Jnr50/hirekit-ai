'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import posthog from 'posthog-js';
import { PostHogProvider as PostHogJsProvider } from 'posthog-js/react';
import { isPostHogKey } from '@/lib/analytics/config';

function PageViewTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!isPostHogKey(process.env.NEXT_PUBLIC_POSTHOG_KEY)) return;
    posthog.capture('$pageview', { $current_url: window.location.href });
  }, [pathname]);

  return null;
}

let initialized = false;

export function PostHogProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
    if (!isPostHogKey(key) || initialized) return;
    initialized = true;

    posthog.init(key, {
      api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST ?? 'https://us.i.posthog.com',
      capture_pageview: false,
      capture_pageleave: true,
      persistence: 'localStorage',
    });
  }, []);

  return (
    <PostHogJsProvider client={posthog}>
      <PageViewTracker />
      {children}
    </PostHogJsProvider>
  );
}

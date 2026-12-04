'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/types/database';

/** Browser Supabase client. Safe to call many times; SSR cookie handling is built in. */
export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}

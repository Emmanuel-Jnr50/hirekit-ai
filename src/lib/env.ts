/** Read a required server-side environment variable and fail loudly at call time. */
export function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

/** Optional server-side variable (features degrade gracefully when absent). */
export function optionalEnv(key: string): string | undefined {
  const value = process.env[key];
  return value && value.trim().length > 0 ? value : undefined;
}

export function getAppUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
}

/**
 * Redirects after OAuth/email confirmation should return to the domain the user
 * is actually on (production, preview, or localhost), not a build-time env value
 * that may be stale after a domain change.
 */
export function getRedirectOrigin(request: Request): string {
  try {
    return new URL(request.url).origin;
  } catch {
    return getAppUrl();
  }
}

/**
 * Only allow same-origin relative paths as post-login destinations.
 * Prevents an open redirect from the `?next=` query parameter.
 */
export function safeNextPath(value: string | null | undefined, fallback = '/dashboard'): string {
  if (!value) return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('\\')) {
    return fallback;
  }
  return value;
}

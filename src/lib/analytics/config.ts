/** PostHog keys are public project keys that start with `phc_`. */
export function isPostHogKey(key: string | undefined): key is string {
  return Boolean(key && key.startsWith('phc_') && !key.includes('...'));
}

import type { FetchLike } from './api-client';

import { TURNSTILE_ACTION } from './turnstile-action';

export { TURNSTILE_ACTION };
const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export type TurnstileVerdict = 'passed' | 'failed' | 'unreachable';

// One verification per token: Cloudflare rejects a second use, and this code never retries one.
export async function verifyTurnstile(
  token: string,
  secret: string,
  hostname: string,
  fetchImpl: FetchLike = fetch,
): Promise<TurnstileVerdict> {
  let data: Record<string, unknown>;
  try {
    const response = await fetchImpl(VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: token }).toString(),
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return 'unreachable';
    data = await response.json();
  } catch {
    return 'unreachable';
  }
  const passed = data?.success === true && data.hostname === hostname
    && data.action === TURNSTILE_ACTION;
  return passed ? 'passed' : 'failed';
}

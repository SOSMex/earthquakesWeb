import { randomBytes } from 'crypto';
import { failure, promoApi } from './api-client';
import type { ApiFailure, ApiResult, FetchLike } from './api-client';
import type { PromoConfig } from './config';
import { parseClaimBody, promoChannel, REFERENCE_PATTERN } from './contract';
import type { PromoAssignment, PromoChannel, PromoState } from './contract';
import { demoClaim, demoScenario, demoState } from './demo';
import { verifyTurnstile } from './turnstile';

export const PROMO_COOKIE = '__Host-smx_promo';
// A `__Host-` cookie needs HTTPS. Plain-HTTP local development uses this name instead.
export const PROMO_DEV_COOKIE = 'smx_promo_dev';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 90;
const MAX_BODY_BYTES = 4096;

export type PromoDeps = {
  config: PromoConfig;
  fetchImpl?: FetchLike;
  newReference?: () => string;
  production?: boolean;
};

const HEADERS = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
};

function reply(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { ...HEADERS, ...(body === null ? {} : { 'Content-Type': 'application/json; charset=utf-8' }), ...extra },
  });
}

function failed(result: ApiFailure, extra: Record<string, string> = {}): Response {
  return reply(
    result.status,
    { error: result.error, ...(result.termsVersion ? { termsVersion: result.termsVersion } : {}) },
    { ...(result.retryAfter ? { 'Retry-After': String(result.retryAfter) } : {}), ...extra },
  );
}

function requestSite(request: Request, deps: PromoDeps) {
  const localDemo = deps.config.mode === 'demo'
    && /^(localhost|127[.]0[.]0[.]1)(:\d+)?$/.test(request.headers.get('host') ?? '');
  const production = deps.production ?? process.env.NODE_ENV === 'production';
  const url = new URL(request.url);
  const host = (request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host).split(',')[0].trim();
  const proto = (request.headers.get('x-forwarded-proto') || url.protocol.replace(':', '')).split(',')[0].trim();
  const secure = (production && !localDemo) || proto === 'https';
  return { origin: `${secure ? 'https' : 'http'}://${host}`, hostname: host.replace(/:\d+$/, ''), secure };
}

export function promoCookieName(secure: boolean): string {
  return secure ? PROMO_COOKIE : PROMO_DEV_COOKIE;
}

export function readReference(cookieHeader: string | null, name: string): string | null {
  const found = (cookieHeader || '').split(';').map((part) => part.trim().split('='))
    .find(([key]) => key === name);
  const value = found?.[1] ?? '';
  return REFERENCE_PATTERN.test(value) ? value : null;
}

function referenceCookie(name: string, reference: string, secure: boolean): string {
  return `${name}=${reference}; Path=/; Max-Age=${COOKIE_MAX_AGE}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

// Campaign state plus, when this browser already holds a reference, its assignment.
// Read-only: no claim, no cookie. The page and GET /api/promo both use it.
export async function promoState(
  deps: PromoDeps,
  channel: PromoChannel,
  reference: string | null,
  scenario?: unknown,
): Promise<ApiResult<PromoState>> {
  const { config } = deps;
  if (config.mode === 'demo') return { ok: true, value: demoState(channel, demoScenario(scenario)) };
  const api = promoApi(config, deps.fetchImpl);
  const [campaign, found] = await Promise.all([
    api.campaign(),
    reference ? api.lookup(reference) : Promise.resolve(null),
  ]);
  if (!campaign.ok) return campaign;
  // A browser that holds a reference may already own a code. Only a definite
  // "not_found" means it does not; any other lookup failure is reported as a
  // retryable error instead of presenting the page as a fresh offer.
  if (found && !found.ok && found.error !== 'not_found') {
    return failure('unavailable', { retryAfter: found.retryAfter ?? 5, definite: false });
  }
  return {
    ok: true,
    value: {
      mode: 'live',
      channel,
      campaign: {
        state: campaign.value.state,
        termsVersion: campaign.value.termsVersion,
        startsAtUtc: campaign.value.startsAtUtc,
        endsAtUtc: campaign.value.endsAtUtc,
      },
      offers: campaign.value.offers.filter((offer) => offer.channel === (channel === 'direct' ? 'telegram' : channel)),
      assignment: found?.ok ? found.value : null,
    },
  };
}

export async function promoGet(request: Request, deps: PromoDeps): Promise<Response> {
  if (deps.config.mode === 'off') return reply(404, null);
  const url = new URL(request.url);
  const site = requestSite(request, deps);
  const reference = readReference(request.headers.get('cookie'), promoCookieName(site.secure));
  const sources = url.searchParams.getAll('source');
  const state = await promoState(deps, promoChannel(sources.length === 1 ? sources[0] : null), reference, url.searchParams.get('demo'));
  return state.ok ? reply(200, state.value) : failed(state);
}

async function readJson(request: Request): Promise<unknown> {
  const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json' || Number(request.headers.get('content-length') || 0) > MAX_BODY_BYTES) return undefined;
  const reader = request.body?.getReader();
  if (!reader) return undefined;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    // eslint-disable-next-line no-await-in-loop
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      // eslint-disable-next-line no-await-in-loop
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return undefined;
  }
}

export async function promoPost(request: Request, deps: PromoDeps): Promise<Response> {
  const { config } = deps;
  if (config.mode === 'off') return reply(404, null);
  const site = requestSite(request, deps);
  const fetchSite = request.headers.get('sec-fetch-site');
  if (request.headers.get('origin') !== site.origin || (fetchSite !== null && fetchSite !== 'same-origin')) {
    return failed(failure('bad_origin'));
  }
  const body = parseClaimBody(await readJson(request), config.mode === 'live');
  if (!body) return failed(failure('invalid_request'));

  if (config.mode === 'demo') {
    const scenario = demoScenario(new URL(request.url).searchParams.get('demo'));
    const demo = demoClaim(body.source, body.store, scenario);
    return demo.ok ? reply(200, demo.value) : failed(demo);
  }

  const verdict = await verifyTurnstile(
    body.captchaToken,
    config.turnstileSecret,
    site.hostname,
    deps.fetchImpl,
  );
  if (verdict === 'failed') return failed(failure('captcha_failed'));
  if (verdict === 'unreachable') {
    return reply(503, { error: 'unavailable' }, { 'Retry-After': '5', 'X-Promo-Fault': 'captcha' });
  }

  const cookieName = promoCookieName(site.secure);
  const existing = readReference(request.headers.get('cookie'), cookieName);
  const reference = existing ?? (deps.newReference ?? (() => randomBytes(32).toString('base64url')))();
  const claim: ApiResult<PromoAssignment> = await promoApi(config, deps.fetchImpl).claim({
    channel: body.source,
    store: body.store,
    reference,
    termsVersion: body.termsVersion,
    idempotencyKey: body.attemptId,
    ...(body.invitation && { invitation: body.invitation }),
  });
  // The browser keeps the reference whenever a code was, or may have been, assigned to it,
  // so a retry after a lost answer recovers the same code instead of taking another.
  const keep = !existing && (claim.ok || !claim.definite);
  const cookie: Record<string, string> = keep ? { 'Set-Cookie': referenceCookie(cookieName, reference, site.secure) } : {};
  return claim.ok ? reply(200, claim.value, cookie) : failed(claim, cookie);
}

// A click can only refer to an existing HttpOnly claim cookie. Neither the
// coupon nor the destination URL is ever submitted to this endpoint.
export async function promoRedeemClick(request: Request, deps: PromoDeps): Promise<Response> {
  if (deps.config.mode !== 'live') return reply(404, null);
  const site = requestSite(request, deps);
  const fetchSite = request.headers.get('sec-fetch-site');
  if (request.headers.get('origin') !== site.origin || (fetchSite !== null && fetchSite !== 'same-origin')) {
    return failed(failure('bad_origin'));
  }
  const reference = readReference(request.headers.get('cookie'), promoCookieName(site.secure));
  // Next.js can wrap an empty POST in a non-null stream.
  if (!reference || Number(request.headers.get('content-length') ?? '0') !== 0) {
    return failed(failure('invalid_request'));
  }
  if (request.body && !(await request.body.getReader().read()).done) {
    return failed(failure('invalid_request'));
  }
  const sent = await promoApi(deps.config, deps.fetchImpl).redeemClick(reference);
  return reply(sent ? 204 : 503, null);
}

// Limit retries per warm instance. SQL enforces the shared ten-minute window.
const faultAfter = { landing: 0, captcha: 0 };
export async function promoFault(request: Request, deps: PromoDeps): Promise<Response> {
  if (deps.config.mode !== 'live') return reply(404, null);
  const site = requestSite(request, deps);
  const fetchSite = request.headers.get('sec-fetch-site');
  if (request.headers.get('origin') !== site.origin || (fetchSite !== null && fetchSite !== 'same-origin')) {
    return failed(failure('bad_origin'));
  }
  const kind = request.headers.get('X-Promo-Fault');
  if (kind !== 'captcha' && kind !== 'landing') return failed(failure('invalid_request'));
  if (Date.now() < faultAfter[kind]) return reply(204, null);
  faultAfter[kind] = Date.now() + 30000;
  const sent = await promoApi(deps.config, deps.fetchImpl).fault(kind);
  return reply(sent ? 204 : 503, null);
}

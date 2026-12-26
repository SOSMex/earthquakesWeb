import type { PromoConfig } from './config';
import { parseAssignment, parseCampaign, PROMO_ERRORS, TERMS_VERSION_PATTERN } from './contract';
import type { PromoAssignment, PromoCampaign, PromoChannel, PromoError, PromoStore } from './contract';

export type FetchLike = typeof fetch;

export type ApiFailure = {
  ok: false; error: PromoError; status: number;
  retryAfter?: number; termsVersion?: string; definite: boolean;
};
export type ApiResult<T> = { ok: true; value: T } | ApiFailure;

export type ClaimRequest = {
  channel: PromoChannel;
  store: PromoStore;
  reference: string;
  termsVersion: string;
  idempotencyKey: string;
  invitation?: string;
};

const STATUS: Record<PromoError, number> = {
  invalid_request: 400,
  bad_origin: 403,
  captcha_failed: 403,
  not_found: 404,
  terms_changed: 409,
  invitation_unavailable: 409,
  exhausted: 410,
  ended: 410,
  busy: 429,
  network_limit: 429,
  not_started: 503,
  paused: 503,
  unavailable: 503,
};

export function failure(error: PromoError, extra: Partial<ApiFailure> = {}): ApiFailure {
  return { ok: false, error, status: STATUS[error], definite: true, ...extra };
}

// The contract's status table. A pair it does not list, a bad credential on our
// side or an unreadable body all become `unavailable`, without detail.
const KNOWN: Record<number, PromoError[]> = {
  400: ['invalid_request'],
  404: ['not_found'],
  409: ['terms_changed', 'invitation_unavailable'],
  410: ['exhausted', 'ended'],
  429: ['busy', 'network_limit'],
  503: ['not_started', 'paused', 'unavailable'],
};

function retrySeconds(raw: string | null): number | undefined {
  const value = Number(raw);
  return raw && Number.isInteger(value) && value > 0 ? Math.min(value, 120) : undefined;
}

function upstreamFailure(status: number, data: unknown, retryAfter: string | null): ApiFailure {
  const body = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
  const error = PROMO_ERRORS.find((item) => item === body.error);
  if (!error || !KNOWN[status]?.includes(error)) {
    // 403 means our service key is wrong; nothing was assigned. Anything else is unknown.
    return failure('unavailable', { retryAfter: 5, definite: status === 403 });
  }
  if (error === 'terms_changed') {
    const current = typeof body.termsVersion === 'string' && TERMS_VERSION_PATTERN.test(body.termsVersion) ? body.termsVersion : undefined;
    return failure(error, { termsVersion: current });
  }
  if (error === 'busy') return failure(error, { retryAfter: retrySeconds(retryAfter) ?? 5 });
  if (error === 'unavailable') return failure(error, { retryAfter: retrySeconds(retryAfter) ?? 5, definite: false });
  return failure(error);
}

export function promoApi(config: PromoConfig, fetchImpl: FetchLike = fetch) {
  async function call<T>(
    path: string,
    body: unknown,
    timeoutMs: number,
    // eslint-disable-next-line no-unused-vars
    parse: (data: unknown) => T | null,
  ): Promise<ApiResult<T>> {
    let response: Response;
    let data: unknown = null;
    try {
      response = await fetchImpl(`${config.apiUrl}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Accept: 'application/json',
          'X-Promo-Service-Key': config.serviceKey,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await response.text();
      data = text ? JSON.parse(text) : null;
    } catch {
      return failure('unavailable', { retryAfter: 5, definite: false });
    }
    if (response.status !== 200) return upstreamFailure(response.status, data, response.headers.get('retry-after'));
    const value = parse(data);
    return value ? { ok: true, value } : failure('unavailable', { retryAfter: 5, definite: false });
  }

  async function signal(path: string, fields: Record<string, string>): Promise<boolean> {
    try {
      const response = await fetchImpl(`${config.apiUrl}${path}`, {
        method: 'POST',
        headers: { 'X-Promo-Service-Key': config.serviceKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaign: config.campaign, ...fields }),
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(2500),
      });
      return response.status === 204;
    } catch {
      return false;
    }
  }

  return {
    redeemClick: (reference: string) => signal('/claims/redeem-click', { reference }),
    fault: (kind: 'captcha' | 'landing') => signal('/faults', { kind }),
    campaign: (): Promise<ApiResult<PromoCampaign>> => call(`/campaigns/${config.campaign}`, undefined, 4000, parseCampaign),
    claim: (request: ClaimRequest): Promise<ApiResult<PromoAssignment>> => call(
      '/claims',
      { campaign: config.campaign, ...request, networkHash: null },
      5000,
      parseAssignment,
    ),
    lookup: (reference: string): Promise<ApiResult<PromoAssignment>> => call(
      '/claims/lookup',
      { campaign: config.campaign, reference },
      4000,
      (data) => {
        const found = parseAssignment(data);
        return found ? { ...found, result: 'recovered' as const } : null;
      },
    ),
  };
}

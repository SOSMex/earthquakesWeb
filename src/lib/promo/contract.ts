// Shapes shared by /promo, /api/promo and the promotions API.
// Mirrors version 1 of the promotions API contract.

export const PROMO_CHANNELS = ['telegram', 'alertsismicomx', 'push', 'direct'] as const;
export type PromoChannel = (typeof PROMO_CHANNELS)[number];

export const PROMO_STORES = ['android', 'ios'] as const;
export type PromoStore = (typeof PROMO_STORES)[number];

export type CampaignState = 'scheduled' | 'active' | 'paused' | 'ended';
export type OfferState = 'available' | 'exhausted' | 'paused';
export type RenewalPeriod = 'year' | 'month';

export type PromoTerms = {
  trialLabel: string;
  renewalAmount: string;
  renewalCurrency: string;
  renewalPeriod: RenewalPeriod;
  redeemByUtc: string;
};

export type PromoOffer = PromoTerms & {
  channel: PromoChannel; store: PromoStore; state: OfferState;
};

export type PromoCampaign = {
  campaign: string;
  state: CampaignState;
  termsVersion: string;
  startsAtUtc: string;
  endsAtUtc: string;
  offers: PromoOffer[];
};

export type PromoAssignment = PromoTerms & {
  result: 'assigned' | 'recovered';
  code: string;
  channel: PromoChannel;
  store: PromoStore;
  termsVersion: string;
  assignedAtUtc: string;
};

export const PROMO_ERRORS = [
  'invalid_request', 'bad_origin', 'captcha_failed', 'not_found', 'invitation_unavailable', 'terms_changed', 'exhausted',
  'ended', 'busy', 'network_limit', 'not_started', 'paused', 'unavailable',
] as const;
export type PromoError = (typeof PROMO_ERRORS)[number];

// What GET /api/promo returns and what the page renders from.
export type PromoState = {
  mode: 'demo' | 'live';
  channel: PromoChannel;
  campaign: { state: CampaignState; termsVersion: string; startsAtUtc: string; endsAtUtc: string };
  offers: PromoOffer[];
  assignment: PromoAssignment | null;
};

export type PromoClaimBody = {
  source: PromoChannel;
  store: PromoStore;
  termsVersion: string;
  attemptId: string;
  captchaToken: string;
  invitation?: string;
};

export const CAMPAIGN_PATTERN = /^[a-z0-9-]{3,40}$/;
export const REFERENCE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const TERMS_VERSION_PATTERN = /^[A-Za-z0-9._-]{1,32}$/;
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const AMOUNT_PATTERN = /^\d{1,6}(\.\d{2})?$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= max;
const isUtc = (value: unknown): value is string => typeof value === 'string' && UTC_PATTERN.test(value);
const oneOf = <T extends string>(list: readonly T[], value: unknown): value is T => typeof value === 'string' && (list as readonly string[]).includes(value);

export const isPromoChannel = (value: unknown): value is PromoChannel => (
  oneOf(PROMO_CHANNELS, value)
);
export const isPromoStore = (value: unknown): value is PromoStore => oneOf(PROMO_STORES, value);

// Keep the acquisition label separate from the public inventory pool.
export function promoChannel(raw: unknown): PromoChannel {
  return isPromoChannel(raw) ? raw : 'direct';
}

function parseTerms(value: Json): PromoTerms | null {
  if (!isText(value.trialLabel, 40) || typeof value.renewalAmount !== 'string' || !AMOUNT_PATTERN.test(value.renewalAmount)) return null;
  if (typeof value.renewalCurrency !== 'string' || !CURRENCY_PATTERN.test(value.renewalCurrency)) return null;
  if (!oneOf(['year', 'month'] as const, value.renewalPeriod) || !isUtc(value.redeemByUtc)) return null;
  return {
    trialLabel: value.trialLabel,
    renewalAmount: value.renewalAmount,
    renewalCurrency: value.renewalCurrency,
    renewalPeriod: value.renewalPeriod,
    redeemByUtc: value.redeemByUtc,
  };
}

export function parseCampaign(value: unknown): PromoCampaign | null {
  if (!isObject(value) || typeof value.campaign !== 'string' || !CAMPAIGN_PATTERN.test(value.campaign)) return null;
  if (!oneOf(['scheduled', 'active', 'paused', 'ended'] as const, value.state)) return null;
  if (typeof value.termsVersion !== 'string' || !TERMS_VERSION_PATTERN.test(value.termsVersion)) return null;
  if (!isUtc(value.startsAtUtc) || !isUtc(value.endsAtUtc)
    || !Array.isArray(value.offers)) return null;
  const offers: PromoOffer[] = [];
  for (let i = 0; i < value.offers.length; i += 1) {
    const item = value.offers[i];
    const terms = isObject(item) ? parseTerms(item) : null;
    if (!isObject(item) || !terms || !isPromoChannel(item.channel)
      || !isPromoStore(item.store)) return null;
    if (!oneOf(['available', 'exhausted', 'paused'] as const, item.state)) return null;
    offers.push({ ...terms, channel: item.channel, store: item.store, state: item.state });
  }
  return {
    campaign: value.campaign,
    state: value.state,
    termsVersion: value.termsVersion,
    startsAtUtc: value.startsAtUtc,
    endsAtUtc: value.endsAtUtc,
    offers,
  };
}

export function parseAssignment(value: unknown): PromoAssignment | null {
  if (!isObject(value)) return null;
  const terms = parseTerms(value);
  if (!terms || !oneOf(['assigned', 'recovered'] as const, value.result) || !isText(value.code, 64)) return null;
  if (!isPromoChannel(value.channel) || !isPromoStore(value.store)
    || !isUtc(value.assignedAtUtc)) return null;
  if (typeof value.termsVersion !== 'string' || !TERMS_VERSION_PATTERN.test(value.termsVersion)) return null;
  return {
    ...terms,
    result: value.result,
    code: value.code,
    channel: value.channel,
    store: value.store,
    termsVersion: value.termsVersion,
    assignedAtUtc: value.assignedAtUtc,
  };
}

const INVITATION = /^[a-f0-9]{64}$/;

export function parseInvitationFragment(hash: string): string | undefined {
  const prefix = '#invite=';
  const token = hash.slice(prefix.length);
  return hash.startsWith(prefix) && INVITATION.test(token) ? token : undefined;
}

export function parseClaimBody(value: unknown, needsCaptcha: boolean): PromoClaimBody | null {
  if (!isObject(value) || !isPromoChannel(value.source) || !isPromoStore(value.store)) return null;
  if (typeof value.termsVersion !== 'string' || !TERMS_VERSION_PATTERN.test(value.termsVersion)) return null;
  if (typeof value.attemptId !== 'string' || !UUID_PATTERN.test(value.attemptId)) return null;
  const captchaToken = typeof value.captchaToken === 'string' ? value.captchaToken : '';
  if (captchaToken.length > 2048 || (needsCaptcha && !captchaToken)) return null;
  const { invitation } = value;
  if (needsCaptcha && value.source === 'push') {
    if (value.store !== 'android' || typeof invitation !== 'string' || !INVITATION.test(invitation)) return null;
  } else if (invitation !== undefined) return null;
  return {
    ...(typeof invitation === 'string' && { invitation }),
    source: value.source,
    store: value.store,
    termsVersion: value.termsVersion,
    attemptId: value.attemptId.toLowerCase(),
    captchaToken,
  };
}

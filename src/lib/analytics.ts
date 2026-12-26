import { track } from '@vercel/analytics';
import { storePlatform } from './store-platform';

export type Store = 'play' | 'app_store';
export type StorePlacement = 'hero' | 'download_section' | 'download_fallback' | 'review_fallback'
  | 'referral' | 'smart_banner' | 'sticky_bar';
type StoreEvents = {
  store_redirect: { store: Store };
  store_click: { store: Store; placement: StorePlacement };
};
type BrowserContext = { url: string; userAgent: string; platform: string; maxTouchPoints: number };
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'] as const;

export function analyticsUtm(search: string): Record<string, string> {
  const params = new URLSearchParams(search);
  const props: Record<string, string> = {};
  UTM_KEYS.forEach((key) => {
    const value = params.get(key);
    // Campaign labels only, never email addresses, URLs, phone numbers or free-form text.
    if (value && value.length <= 100 && /^[\p{L}\p{N}_ -]+$/u.test(value)
      && /[\p{L}]/u.test(value)) props[key] = value;
  });
  return props;
}

function analyticsRoute(pathname: string): string {
  if (/^\/invite\//.test(pathname)) return '/invite/[code]';
  if (/^\/join\//.test(pathname)) return '/join/[code]';
  if (/^\/event\//.test(pathname)) return '/event/[id]';
  return pathname;
}

export function analyticsUrl(value: string): string {
  const url = new URL(value);
  const route = analyticsRoute(url.pathname);
  const campaign = route === url.pathname && !/^\/promo(?:\/|$)/.test(route)
    ? analyticsUtm(url.search) : {};
  url.pathname = route;
  url.search = new URLSearchParams(campaign).toString();
  url.hash = '';
  return url.toString();
}

function browserContext(): BrowserContext {
  return {
    url: window.location.href,
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
  };
}

export function trackStoreEvent<E extends keyof StoreEvents>(
  name: E,
  props: StoreEvents[E],
  context?: BrowserContext,
  send: typeof track = track,
): void {
  try {
    const browser = context ?? browserContext();
    const url = new URL(browser.url);
    const platform = storePlatform(browser.userAgent, browser.platform, browser.maxTouchPoints);
    send(name, {
      route: analyticsRoute(url.pathname),
      platform: platform === 'unknown' ? 'desktop' : platform,
      ...props,
      ...analyticsUtm(url.search),
    });
  } catch {
    // Measurement is best effort and must never prevent navigation.
  }
}

export function redirectToStore(
  destination: string,
  store: Store,
  // eslint-disable-next-line no-unused-vars
  replace: (url: string) => void,
  context?: BrowserContext,
  send: typeof track = track,
): void {
  trackStoreEvent('store_redirect', { store }, context, send);
  replace(destination);
}

// RFC-050 promo. Closed lists only: the store code, the reference and the terms
// never reach analytics, and no free text is accepted as a property.
export type PromoChannelLabel = 'telegram' | 'alertsismicomx' | 'push' | 'direct';
export type PromoStoreLabel = 'android' | 'ios';
export type PromoOutcome = 'assigned' | 'recovered' | 'exhausted' | 'ended' | 'paused' | 'not_started'
| 'captcha_failed' | 'busy' | 'error';
type PromoBase = {
  channel: PromoChannelLabel;
  store: PromoStoreLabel;
  entry_channel?: PromoChannelLabel;
};
type PromoEvents = {
  promo_entry: { channel: PromoChannelLabel; link_kind: 'personal' | 'missing' | 'malformed' | 'public' };
  promo_request: PromoBase;
  promo_store_change: PromoBase;
  promo_skip: PromoBase;
  promo_view: PromoBase & { state: 'offer' | 'coupon' | 'closed'; assignment_channel?: PromoChannelLabel };
  promo_claim: PromoBase & { outcome: PromoOutcome };
  promo_copy: PromoBase;
  promo_redeem_click: PromoBase;
  promo_guide: PromoBase & { step: 1 | 2 | 3 };
};

const PROMO_LABELS: Record<string, readonly (string | number)[]> = {
  channel: ['telegram', 'alertsismicomx', 'push', 'direct'],
  entry_channel: ['telegram', 'alertsismicomx', 'push', 'direct'],
  assignment_channel: ['telegram', 'alertsismicomx', 'push', 'direct'],
  link_kind: ['personal', 'missing', 'malformed', 'public'],
  store: ['android', 'ios'],
  state: ['offer', 'coupon', 'closed'],
  outcome: ['assigned', 'recovered', 'exhausted', 'ended', 'paused', 'not_started', 'captcha_failed', 'busy', 'error'],
  step: [1, 2, 3],
};

export function trackPromoEvent<E extends keyof PromoEvents>(
  name: E,
  props: PromoEvents[E],
  send: typeof track = track,
) {
  try {
    const safe = Object.entries(props).filter(([key, value]) => PROMO_LABELS[key]?.includes(value));
    if (safe.length === Object.keys(props).length) {
      send(name, { campaign: 'navidad-2026', ...Object.fromEntries(safe) });
    }
  } catch { /* Measurement must not block the gift. */ }
}

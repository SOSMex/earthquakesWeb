import { CAMPAIGN_PATTERN } from './contract';

export type PromoMode = 'off' | 'demo' | 'live';

export type PromoConfig = {
  mode: PromoMode;
  campaign: string;
  apiUrl: string;
  serviceKey: string;
  turnstileSecret: string;
  turnstileSiteKey: string;
  telegramUrl: string | null;
};

type Env = Record<string, string | undefined>;

const OFF: PromoConfig = { mode: 'off', campaign: '', apiUrl: '', serviceKey: '', turnstileSecret: '', turnstileSiteKey: '', telegramUrl: null };

function httpsUrl(raw: string | undefined, localAllowed: boolean): string {
  try {
    const url = new URL(raw || '');
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.protocol !== 'https:' && !(localAllowed && local && url.protocol === 'http:')) return '';
    return url.origin + url.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function telegramUrl(raw: string | undefined): string | null {
  return /^https:\/\/t\.me\/[A-Za-z0-9_+]{3,64}$/.test(raw || '') ? (raw as string) : null;
}

// Anything other than a complete `demo` or `live` setup leaves the feature off (404).
export function promoConfig(env: Env = process.env): PromoConfig {
  const mode = env.PROMO_MODE;
  if (mode === 'demo') return { ...OFF, mode: 'demo', campaign: 'demo', telegramUrl: telegramUrl(env.PROMO_TELEGRAM_URL) };
  if (mode !== 'live') return OFF;
  const config: PromoConfig = {
    mode: 'live',
    campaign: env.PROMO_CAMPAIGN || '',
    apiUrl: httpsUrl(env.PROMO_API_URL, env.NODE_ENV !== 'production'),
    serviceKey: env.PROMO_SERVICE_KEY || '',
    turnstileSecret: env.TURNSTILE_SECRET_KEY || '',
    turnstileSiteKey: env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '',
    telegramUrl: telegramUrl(env.PROMO_TELEGRAM_URL),
  };
  const complete = CAMPAIGN_PATTERN.test(config.campaign) && config.apiUrl
    && config.serviceKey && config.turnstileSecret && config.turnstileSiteKey;
  return complete ? config : OFF;
}

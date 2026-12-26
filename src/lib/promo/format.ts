import type { PromoStore, PromoTerms } from './contract';

export const STORE_NAMES: Record<PromoStore, string> = { android: 'Google Play', ios: 'App Store' };

const PERIODS: Record<PromoTerms['renewalPeriod'], string> = { year: 'al año', month: 'al mes' };

// "179.00" + MXN + year -> "$179 MXN al año". Values always come from the API offer.
export function renewalText(terms: Pick<PromoTerms, 'renewalAmount' | 'renewalCurrency' | 'renewalPeriod'>): string {
  const amount = terms.renewalAmount.replace(/\.00$/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `$${amount} ${terms.renewalCurrency} ${PERIODS[terms.renewalPeriod]}`;
}

// The redeem-by date as people in Mexico read it, whatever the visitor's own time zone.
export function redeemByText(redeemByUtc: string): string {
  const text = new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: false,
  }).format(new Date(redeemByUtc));
  return `${text} h, hora de Ciudad de México`;
}

export function shortDeadline(redeemByUtc: string): string {
  const parts = new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(redeemByUtc));
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const { day, month, year, hour, minute } = values;
  return `${day} ${month} ${year} · ${hour}:${minute} CDMX`;
}

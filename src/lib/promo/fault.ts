export type PromoFault = 'captcha' | 'landing';

// Best effort only. No error text, URL, coupon, visitor reference or form data.
export function reportPromoFault(kind: PromoFault) {
  fetch('/api/promo/fault', {
    method: 'POST',
    headers: { 'X-Promo-Fault': kind },
    credentials: 'omit',
    keepalive: true,
    referrerPolicy: 'no-referrer',
  }).catch(() => {});
}

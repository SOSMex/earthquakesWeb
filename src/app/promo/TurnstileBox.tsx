'use client';

import { reportPromoFault } from '@/lib/promo/fault';
import { useEffect, useRef } from 'react';
import { TURNSTILE_ACTION } from '@/lib/promo/turnstile-action';

type TurnstileApi = {
  // eslint-disable-next-line no-unused-vars
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  // eslint-disable-next-line no-unused-vars
  remove: (id: string) => void;
};

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

function turnstile(): TurnstileApi | undefined {
  return (window as unknown as { turnstile?: TurnstileApi }).turnstile;
}

function loadScript(): Promise<void> {
  if (turnstile()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_URL}"]`);
    const script = existing ?? document.createElement('script');
    script.addEventListener('load', () => resolve());
    script.addEventListener('error', () => reject(new Error('turnstile')));
    if (!existing) {
      script.src = SCRIPT_URL;
      script.async = true;
      document.head.appendChild(script);
    }
  });
}

// Cloudflare Turnstile, loaded only on /promo and only in live mode. The token is
// verified on the server (hostname and action included) and is single use: the parent
// remounts this component with a new `key` after every attempt.
type Props = {
  siteKey: string;
  // eslint-disable-next-line no-unused-vars
  onToken: (token: string) => void;
};
export function TurnstileBox({ siteKey, onToken }: Props) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let widget: string | undefined;
    let cancelled = false;
    const failed = () => {
      if (!cancelled) { onToken(''); reportPromoFault('captcha'); }
    };
    loadScript().then(() => {
      const api = turnstile();
      if (cancelled || !box.current) return;
      if (!api) { failed(); return; }
      widget = api.render(box.current, {
        sitekey: siteKey,
        action: TURNSTILE_ACTION,
        language: 'es',
        callback: (token: string) => onToken(token),
        'expired-callback': () => onToken(''),
        'error-callback': failed,
      });
    }).catch(failed);
    return () => {
      cancelled = true;
      if (widget) turnstile()?.remove(widget);
    };
  }, [siteKey, onToken]);

  return <div ref={box} />;
}

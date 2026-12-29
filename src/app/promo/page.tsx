import type { Metadata } from 'next';
import { Fraunces, Montserrat } from 'next/font/google';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { promoConfig } from '@/lib/promo/config';
import { isPromoStore, promoChannel } from '@/lib/promo/contract';
import type { PromoStore } from '@/lib/promo/contract';
import { DEMO_SCENARIOS } from '@/lib/promo/demo';
import { storePlatform } from '@/lib/store-platform';
import { PromoLanding } from './PromoLanding';
import styles from './promo.module.css';

// RFC-050 (workspace). This page has no effects: it never claims a code, never sets a
// cookie and never calls the promotions API. The browser asks /api/promo for state.
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const sans = Montserrat({ subsets: ['latin'], weight: ['400', '600', '700'], variable: '--font-promo-sans' });
const serif = Fraunces({ subsets: ['latin'], weight: ['600'], variable: '--font-promo-serif' });

export const metadata: Metadata = {
  title: 'Un regalo de Sismos MX',
  description: 'Un agradecimiento para la comunidad de Sismos MX.',
  robots: { index: false, follow: false, nocache: true },
  alternates: { canonical: null },
  referrer: 'no-referrer',
};

type Search = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function PromoPage({ searchParams: query }: {
  searchParams: Promise<Search>
}) {
  const searchParams = await query;
  const config = promoConfig();
  if (config.mode === 'off') notFound();

  const requested = first(searchParams.platform);
  const detected = storePlatform((await headers()).get('user-agent') || '');
  // The query and the user agent are only a suggestion; the visitor can switch store.
  let suggested: PromoStore | null = null;
  if (isPromoStore(requested)) suggested = requested;
  else if (detected !== 'unknown') suggested = detected;

  const scenario = first(searchParams.demo);
  const demo = config.mode === 'demo' && DEMO_SCENARIOS.some((item) => item === scenario) ? (scenario as string) : null;

  return (
    <main className={`${styles.page} ${sans.variable} ${serif.variable}`}>
      <PromoLanding
        key={[config.mode, promoChannel(searchParams.source), suggested, demo].join(':')}
        live={config.mode === 'live'}
        channel={promoChannel(searchParams.source)}
        suggestedStore={suggested}
        siteKey={config.turnstileSiteKey}
        demo={demo}
        telegramUrl={config.telegramUrl}
      />
    </main>
  );
}

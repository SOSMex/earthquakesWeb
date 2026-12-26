import { failure } from './api-client';
import type { ApiResult } from './api-client';
import type { PromoAssignment, PromoChannel, PromoOffer, PromoState, PromoStore } from './contract';

// Demo mode never talks to the API or to Turnstile. `?demo=` picks which answer
// the page gets, so every state can be reviewed without a campaign.
export const DEMO_SCENARIOS = [
  'ok', 'returning', 'other_store', 'exhausted', 'paused', 'not_started', 'ended', 'captcha', 'busy', 'network',
] as const;
export type DemoScenario = (typeof DEMO_SCENARIOS)[number];

export const DEMO_CODE = 'DEMO-7K4P-MX';

export function demoScenario(raw: unknown): DemoScenario {
  return DEMO_SCENARIOS.find((item) => item === raw) ?? 'ok';
}

const TERMS = { renewalAmount: '179.00', renewalCurrency: 'MXN', renewalPeriod: 'year' as const, redeemByUtc: '2027-01-01T00:00:00Z' };
const TRIAL: Record<PromoStore, string> = { android: '30 días', ios: '1 mes' };

function demoAssignment(channel: PromoChannel, store: PromoStore, result: PromoAssignment['result']): PromoAssignment {
  return { ...TERMS, redeemByUtc: store === 'ios' ? '2027-01-01T08:00:00Z' : TERMS.redeemByUtc, trialLabel: TRIAL[store], result, code: DEMO_CODE, channel, store, termsVersion: 'demo', assignedAtUtc: '2026-12-28T18:04:11Z' };
}

export function demoState(channel: PromoChannel, scenario: DemoScenario): PromoState {
  const campaignStates = { paused: 'paused', not_started: 'scheduled', ended: 'ended' } as const;
  const offers: PromoOffer[] = (['android', 'ios'] as const).map((store) => ({
    ...TERMS,
    redeemByUtc: store === 'ios' ? '2027-01-01T08:00:00Z' : TERMS.redeemByUtc,
    trialLabel: TRIAL[store],
    channel,
    store,
    state: scenario === 'exhausted' ? 'exhausted' : 'available',
  }));
  return {
    mode: 'demo',
    channel,
    campaign: {
      state: campaignStates[scenario as keyof typeof campaignStates] ?? 'active',
      termsVersion: 'demo',
      startsAtUtc: '2026-12-27T00:00:00Z',
      endsAtUtc: '2026-12-30T00:00:00Z',
    },
    offers,
    assignment: scenario === 'returning' ? demoAssignment(channel, 'android', 'recovered') : null,
  };
}

export function demoClaim(
  channel: PromoChannel,
  store: PromoStore,
  scenario: DemoScenario,
): ApiResult<PromoAssignment> {
  switch (scenario) {
    case 'exhausted': return failure('exhausted');
    case 'paused': return failure('paused');
    case 'not_started': return failure('not_started');
    case 'ended': return failure('ended');
    case 'captcha': return failure('captcha_failed');
    case 'busy': return failure('busy', { retryAfter: 5 });
    case 'network': return failure('unavailable', { retryAfter: 5 });
    case 'other_store': return { ok: true, value: demoAssignment(channel, store === 'android' ? 'ios' : 'android', 'recovered') };
    case 'returning': return { ok: true, value: demoAssignment(channel, 'android', 'recovered') };
    default: return { ok: true, value: demoAssignment(channel, store, 'assigned') };
  }
}

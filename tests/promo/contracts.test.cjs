const test = require('node:test');
const assert = require('node:assert/strict');
const { promoConfig } = require('../../.tmp/promo/lib/promo/config');
const { promoGet, promoPost, PROMO_COOKIE, PROMO_DEV_COOKIE } = require('../../.tmp/promo/lib/promo/handler');
const { shortDeadline } = require('../../.tmp/promo/lib/promo/format');
const { DEMO_CODE } = require('../../.tmp/promo/lib/promo/demo');
const { playRedeemUrl, appStoreRedeemUrl } = require('../../.tmp/promo/config/stores');
const { analyticsUrl, trackPromoEvent } = require('../../.tmp/promo/lib/analytics');

// Everything here is fictitious: no real campaign, key or store code.
const ORIGIN = 'https://sismosmx.app';
const REFERENCE = 'r'.repeat(43);
const ATTEMPT = '0b6f0c1e-5d0e-4f0e-9a3b-2f6f7f3f8a11';
const LIVE_ENV = {
  PROMO_MODE: 'live',
  PROMO_CAMPAIGN: 'ensayo-ficticio',
  PROMO_API_URL: 'https://api.example.test/api/sismos/info/promotions/v1',
  PROMO_SERVICE_KEY: 'test-service-key',
  TURNSTILE_SECRET_KEY: 'test-turnstile-secret',
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'test-site-key',
  NODE_ENV: 'production',
};
const live = promoConfig(LIVE_ENV);
const demo = promoConfig({ PROMO_MODE: 'demo' });
const off = promoConfig({});

const TERMS = { trialLabel: '30 días', renewalAmount: '179.00', renewalCurrency: 'MXN', renewalPeriod: 'year', redeemByUtc: '2027-01-05T05:59:59Z' };
const CAMPAIGN = {
  campaign: 'ensayo-ficticio', state: 'active', termsVersion: 'v1', startsAtUtc: '2027-01-01T06:00:00Z', endsAtUtc: '2027-01-04T06:00:00Z',
  offers: [
    { ...TERMS, channel: 'telegram', store: 'android', state: 'available' },
    { ...TERMS, channel: 'push', store: 'android', state: 'available' },
  ],
};
const ASSIGNMENT = { ...TERMS, result: 'assigned', claimId: 'x', code: 'FAKE-CODE-0001', channel: 'telegram', store: 'android', termsVersion: 'v1', assignedAtUtc: '2027-01-02T00:00:00Z' };

const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

// Records every outbound call and answers Turnstile and the promotions API.
function upstream({ captcha = { success: true, hostname: 'sismosmx.app', action: 'promo_claim' }, claim = () => json(200, ASSIGNMENT), lookup = () => json(404, { error: 'not_found' }) } = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    if (url.includes('challenges.cloudflare.com')) return json(200, captcha);
    if (url.endsWith('/claims/lookup')) return lookup();
    if (url.endsWith('/claims')) return claim();
    if (url.includes('/campaigns/')) return json(200, CAMPAIGN);
    throw new Error(`unexpected ${url}`);
  };
  return { calls, fetchImpl, api: () => calls.filter((call) => call.url.startsWith(LIVE_ENV.PROMO_API_URL)) };
}

function post(body, { headers = {}, cookie, raw, url = `${ORIGIN}/api/promo` } = {}) {
  return new Request(url, {
    method: 'POST',
    headers: {
      host: 'sismosmx.app', origin: ORIGIN, 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers,
    },
    body: raw ?? JSON.stringify(body),
  });
}
const BODY = { source: 'telegram', store: 'android', termsVersion: 'v1', attemptId: ATTEMPT, captchaToken: 'token-1' };
const get = (query = '', cookie) => new Request(`${ORIGIN}/api/promo${query}`, { headers: { host: 'sismosmx.app', ...(cookie ? { cookie } : {}) } });

test('anything but a complete demo or live setup leaves the feature off', () => {
  assert.equal(off.mode, 'off');
  assert.equal(promoConfig({ PROMO_MODE: 'LIVE' }).mode, 'off');
  for (const missing of ['PROMO_CAMPAIGN', 'PROMO_API_URL', 'PROMO_SERVICE_KEY', 'TURNSTILE_SECRET_KEY', 'NEXT_PUBLIC_TURNSTILE_SITE_KEY']) {
    assert.equal(promoConfig({ ...LIVE_ENV, [missing]: '' }).mode, 'off', missing);
  }
  assert.equal(promoConfig({ ...LIVE_ENV, PROMO_API_URL: 'http://api.example.test' }).mode, 'off');
  assert.equal(promoConfig({ ...LIVE_ENV, PROMO_CAMPAIGN: 'Bad Campaign' }).mode, 'off');
  assert.equal(live.mode, 'live');
});

test('mode off answers 404 with no body and calls nothing', async () => {
  const net = upstream();
  for (const response of [await promoGet(get(), { config: off, fetchImpl: net.fetchImpl }), await promoPost(post(BODY), { config: off, fetchImpl: net.fetchImpl })]) {
    assert.equal(response.status, 404);
    assert.equal(await response.text(), '');
  }
  assert.equal(net.calls.length, 0);
});

test('GET reads state, never claims and never sets a cookie', async () => {
  const net = upstream();
  const response = await promoGet(get('?source=push'), { config: live, fetchImpl: net.fetchImpl, production: true });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.deepEqual(body.offers.map((offer) => offer.channel), ['push']);
  assert.equal(body.assignment, null);
  assert.deepEqual(net.api().map((call) => call.init.method), ['GET']);
  assert.equal(net.api()[0].init.headers['X-Promo-Service-Key'], 'test-service-key');
});

test('GET with the cookie recovers the same code through lookup only', async () => {
  const net = upstream({ lookup: () => json(200, { ...ASSIGNMENT, result: 'recovered' }) });
  const response = await promoGet(get('', `${PROMO_COOKIE}=${REFERENCE}`), { config: live, fetchImpl: net.fetchImpl, production: true });
  const body = await response.json();
  assert.equal(body.assignment.code, 'FAKE-CODE-0001');
  assert.equal(net.api().some((call) => call.url.endsWith('/claims')), false);
  assert.equal(response.headers.get('set-cookie'), null);
});

test('GET with a cookie reports a retryable error when lookup fails, never a fresh offer', async () => {
  const failures = [
    () => json(503, { error: 'unavailable' }, { 'Retry-After': '9' }),
    () => json(429, { error: 'busy' }),
    () => json(500, { error: 'boom' }),
    () => { throw new Error('socket hang up'); },
  ];
  for (const lookup of failures) {
    const net = upstream({ lookup });
    // eslint-disable-next-line no-await-in-loop
    const response = await promoGet(get('', `${PROMO_COOKIE}=${REFERENCE}`), { config: live, fetchImpl: net.fetchImpl, production: true });
    assert.equal(response.status, 503);
    // eslint-disable-next-line no-await-in-loop
    assert.deepEqual(await response.json(), { error: 'unavailable' });
    assert.ok(response.headers.get('retry-after'));
    assert.equal(response.headers.get('set-cookie'), null);
    assert.equal(net.api().some((call) => call.url.endsWith('/claims')), false);
  }
  // A definite "no claim for this reference" still shows the offer.
  const net = upstream({ lookup: () => json(404, { error: 'not_found' }) });
  const fresh = await promoGet(get('', `${PROMO_COOKIE}=${REFERENCE}`), { config: live, fetchImpl: net.fetchImpl, production: true });
  assert.equal(fresh.status, 200);
  assert.equal((await fresh.json()).assignment, null);
});

test('direct traffic uses public inventory without attributing it to Telegram', async () => {
  const net = upstream({ claim: () => json(200, { ...ASSIGNMENT, channel: 'direct' }) });
  const deps = { config: live, fetchImpl: net.fetchImpl, production: true };
  const bodies = await Promise.all(['', '?source=evil', '?source=', '?source=telegram&source=push', '?source=direct']
    .map(async (query) => (await promoGet(get(query), deps)).json()));
  for (const body of bodies) {
    assert.equal(body.channel, 'direct');
    assert.deepEqual(body.offers.map((offer) => offer.channel), ['telegram']);
  }
  const result = await promoPost(post({ ...BODY, source: 'direct' }), deps);
  assert.equal((await result.json()).channel, 'direct');
  assert.equal(JSON.parse(net.api().at(-1).init.body).channel, 'direct');
  const events = [];
  trackPromoEvent('promo_request', { channel: 'direct', store: 'android' }, (name, data) => events.push(data.channel));
  assert.deepEqual(events, ['direct']);
});

test('POST rejects a foreign origin before Turnstile or the API', async () => {
  for (const headers of [{ origin: 'https://evil.example' }, { origin: '' }, { 'sec-fetch-site': 'cross-site' }]) {
    const net = upstream();
    // eslint-disable-next-line no-await-in-loop
    const response = await promoPost(post(BODY, { headers }), { config: live, fetchImpl: net.fetchImpl, production: true });
    assert.equal(response.status, 403);
    // eslint-disable-next-line no-await-in-loop
    assert.deepEqual(await response.json(), { error: 'bad_origin' });
    assert.equal(net.calls.length, 0);
  }
});

test('POST rejects non-JSON, oversized and malformed bodies before any call', async () => {
  const cases = [
    post(BODY, { headers: { 'content-type': 'text/plain' } }),
    post(null, { raw: 'x'.repeat(5000) }),
    post(null, { raw: '{not json' }),
    post({ ...BODY, store: 'windows' }),
    post({ ...BODY, source: 'sms' }),
    post({ ...BODY, attemptId: 'nope' }),
    post({ ...BODY, captchaToken: '' }),
  ];
  for (const request of cases) {
    const net = upstream();
    // eslint-disable-next-line no-await-in-loop
    const response = await promoPost(request, { config: live, fetchImpl: net.fetchImpl, production: true });
    assert.equal(response.status, 400);
    assert.equal(net.calls.length, 0);
  }
});

test('a failed CAPTCHA never reaches the promotions API', async () => {
  for (const captcha of [{ success: false }, { success: true, hostname: 'evil.example', action: 'promo_claim' }, { success: true, hostname: 'sismosmx.app', action: 'other' }]) {
    const net = upstream({ captcha });
    // eslint-disable-next-line no-await-in-loop
    const response = await promoPost(post(BODY), { config: live, fetchImpl: net.fetchImpl, production: true });
    assert.equal(response.status, 403);
    // eslint-disable-next-line no-await-in-loop
    assert.deepEqual(await response.json(), { error: 'captcha_failed' });
    assert.equal(net.api().length, 0);
    assert.equal(response.headers.get('set-cookie'), null);
  }
});

test('a first claim sets the __Host- cookie and sends the reference only to the API', async () => {
  const net = upstream();
  const response = await promoPost(post(BODY), { config: live, fetchImpl: net.fetchImpl, production: true, newReference: () => REFERENCE });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.code, 'FAKE-CODE-0001');
  assert.equal(JSON.stringify(body).includes(REFERENCE), false);
  const cookie = response.headers.get('set-cookie');
  assert.match(cookie, new RegExp(`^${PROMO_COOKIE}=${REFERENCE}; Path=/; Max-Age=\\d+; HttpOnly; SameSite=Lax; Secure$`));
  const sent = JSON.parse(net.api()[0].init.body);
  assert.deepEqual(sent, { campaign: 'ensayo-ficticio', channel: 'telegram', store: 'android', reference: REFERENCE, termsVersion: 'v1', idempotencyKey: ATTEMPT, networkHash: null });
});

test('the same cookie keeps its reference and receives the recovered code', async () => {
  const net = upstream({ claim: () => json(200, { ...ASSIGNMENT, result: 'recovered' }) });
  const response = await promoPost(post({ ...BODY, store: 'ios' }, { cookie: `other=1; ${PROMO_COOKIE}=${REFERENCE}` }), {
    config: live, fetchImpl: net.fetchImpl, production: true, newReference: () => { throw new Error('must reuse the cookie'); },
  });
  const body = await response.json();
  assert.equal(body.result, 'recovered');
  assert.equal(body.store, 'android');
  assert.equal(JSON.parse(net.api()[0].init.body).reference, REFERENCE);
  assert.equal(response.headers.get('set-cookie'), null);
});

const statuses = [
  [404, 'not_found', 404], [409, 'terms_changed', 409], [410, 'exhausted', 410], [410, 'ended', 410],
  [429, 'busy', 429], [429, 'network_limit', 429], [503, 'not_started', 503], [503, 'paused', 503], [503, 'unavailable', 503],
  [403, 'forbidden', 503], [500, 'boom', 503], [410, 'busy', 503],
];
for (const [upstreamStatus, error, status] of statuses) {
  test(`API ${upstreamStatus} ${error} maps to ${status}`, async () => {
    const net = upstream({ claim: () => json(upstreamStatus, { error, termsVersion: 'v2', code: 'LEAK' }, { 'Retry-After': '7' }) });
    const response = await promoPost(post(BODY), { config: live, fetchImpl: net.fetchImpl, production: true, newReference: () => REFERENCE });
    const body = await response.json();
    assert.equal(response.status, status);
    assert.equal(body.code, undefined);
    assert.equal(body.error, status === 503 && !['not_started', 'paused', 'unavailable'].includes(error) ? 'unavailable' : error);
    if (error === 'terms_changed') assert.equal(body.termsVersion, 'v2');
    // Definite refusals leave no cookie; an uncertain answer keeps the reference for the retry.
    const uncertain = body.error === 'unavailable' && upstreamStatus !== 403;
    assert.equal(response.headers.get('set-cookie') !== null, uncertain);
  });
}

test('a lost API answer keeps the reference so the retry recovers the same code', async () => {
  const net = upstream({ claim: () => { throw new Error('socket hang up'); } });
  const response = await promoPost(post(BODY), { config: live, fetchImpl: net.fetchImpl, production: true, newReference: () => REFERENCE });
  assert.equal(response.status, 503);
  assert.match(response.headers.get('set-cookie'), new RegExp(`^${PROMO_COOKIE}=${REFERENCE};`));
});

test('plain HTTP development uses the non-prefixed cookie without Secure', async () => {
  const net = upstream({ captcha: { success: true, hostname: 'localhost', action: 'promo_claim' } });
  const request = new Request('http://localhost:3000/api/promo', {
    method: 'POST', headers: { host: 'localhost:3000', origin: 'http://localhost:3000', 'content-type': 'application/json' }, body: JSON.stringify(BODY),
  });
  const response = await promoPost(request, { config: live, fetchImpl: net.fetchImpl, production: false, newReference: () => REFERENCE });
  assert.match(response.headers.get('set-cookie'), new RegExp(`^${PROMO_DEV_COOKIE}=`));
  assert.equal(response.headers.get('set-cookie').includes('Secure'), false);
});

test('demo mode never calls Turnstile or the API and returns the fake code', async () => {
  const net = upstream();
  const state = await (await promoGet(get('?demo=exhausted'), { config: demo, fetchImpl: net.fetchImpl, production: true })).json();
  assert.equal(state.mode, 'demo');
  assert.equal(state.offers.every((offer) => offer.state === 'exhausted'), true);
  const claim = await promoPost(post({ ...BODY, captchaToken: '' }), { config: demo, fetchImpl: net.fetchImpl, production: true });
  assert.equal((await claim.json()).code, DEMO_CODE);
  assert.equal(claim.headers.get('set-cookie'), null);
  const refused = await promoPost(post({ ...BODY, captchaToken: '' }, { url: `${ORIGIN}/api/promo?demo=captcha` }), { config: demo, fetchImpl: net.fetchImpl, production: true });
  assert.equal(refused.status, 403);
  assert.equal(net.calls.length, 0);
});

test('redeem links are fixed and encode the code', () => {
  const play = new URL(playRedeemUrl('AB C&x=1#y'));
  assert.equal(play.origin + play.pathname, 'https://play.google.com/redeem');
  assert.deepEqual([...play.searchParams.keys()], ['code']);
  assert.equal(play.searchParams.get('code'), 'AB C&x=1#y');
  const apple = new URL(appStoreRedeemUrl('AB C&id=9'));
  assert.equal(apple.origin + apple.pathname, 'https://apps.apple.com/redeem');
  assert.equal(apple.searchParams.get('ctx'), 'offercodes');
  assert.equal(apple.searchParams.get('id'), '6473684021');
  assert.equal(apple.searchParams.get('code'), 'AB C&id=9');
  assert.equal(apple.searchParams.getAll('id').length, 1);
});

test('analytics never carries a code, a reference or free text', () => {
  assert.equal(analyticsUrl(`${ORIGIN}/promo?source=push&platform=android&code=FAKE-CODE-0001#x`), `${ORIGIN}/promo`);
  const sent = [];
  const send = (name, props) => sent.push([name, props]);
  trackPromoEvent('promo_claim', { channel: 'push', store: 'android', outcome: 'assigned' }, send);
  trackPromoEvent('promo_copy', { channel: 'telegram', store: 'ios' }, send);
  trackPromoEvent('promo_claim', { channel: 'push', store: 'android', outcome: 'FAKE-CODE-0001' }, send);
  trackPromoEvent('promo_copy', { channel: 'telegram', store: 'ios', code: 'FAKE-CODE-0001' }, send);
  trackPromoEvent('promo_view', { channel: 'sms', store: 'ios', state: 'offer' }, send);
  assert.deepEqual(sent, [
    ['promo_claim', { campaign: 'navidad-2026', channel: 'push', store: 'android', outcome: 'assigned' }],
    ['promo_copy', { campaign: 'navidad-2026', channel: 'telegram', store: 'ios' }],
  ]);
});

test('promo funnel never forwards arbitrary UTM strings and marks attempts separately', () => {
  assert.equal(analyticsUrl(ORIGIN + '/promo?utm_campaign=FAKE-CODE-0001&source=telegram'), ORIGIN + '/promo');
  const events = [];
  const send = (name, data) => events.push([name, data]);
  const dims = { channel: 'push', store: 'android' };
  for (const event of ['promo_request', 'promo_store_change', 'promo_skip', 'promo_redeem_click']) {
    trackPromoEvent(event, dims, send);
    assert.deepEqual(events.at(-1), [event, { campaign: 'navidad-2026', ...dims }]);
  }
  trackPromoEvent('promo_request', { ...dims, captchaToken: 'fake' }, send);
  assert.equal(events.length, 4);
});

test('compiled loopback demo allows only same-origin simulation and keeps live HTTPS-only', async () => {
  const host = '127.0.0.1:41927';
  const origin = 'http://' + host;
  const request = (site) => post(BODY, { headers: { host, origin: site }, url: origin + '/api/promo' });
  const net = upstream();
  for (const [config, site, status] of [[demo, origin, 200], [demo, ORIGIN, 403], [live, origin, 403]]) {
    const response = await promoPost(request(site), { config, production: true, fetchImpl: net.fetchImpl });
    assert.equal(response.status, status);
  }
  assert.equal(net.calls.length, 0);
});

test('redeem clicks require live mode, same-origin and an existing claim cookie', async () => {
  const { promoRedeemClick } = require('../../.tmp/promo/lib/promo/handler');
  const calls = [];
  const deps = {
    config: promoConfig(LIVE_ENV), production: true,
    fetchImpl: async (url, init) => { calls.push({ url, init }); return new Response(null, { status: 204 }); },
  };
  const request = (headers = {}, body) => new Request(ORIGIN + '/api/promo/redeem-click', {
    method: 'POST', body, headers: { host: 'sismosmx.app', origin: ORIGIN, cookie: PROMO_COOKIE + '=' + REFERENCE, ...headers },
  });
  assert.equal((await promoRedeemClick(request(), { ...deps, config: promoConfig({ PROMO_MODE: 'demo' }) })).status, 404);
  assert.equal((await promoRedeemClick(request({ origin: 'https://other.test' }), deps)).status, 403);
  assert.equal((await promoRedeemClick(request({ cookie: '' }), deps)).status, 400);
  assert.equal((await promoRedeemClick(request({}, 'ignored'), deps)).status, 400);
  assert.equal(calls.length, 0);
  // Next exposes bodyless requests as empty readable streams in the live route.
  const empty = new Request(request(), {
    body: new ReadableStream({ start(controller) { controller.close(); } }), duplex: 'half',
  });
  const res = await promoRedeemClick(empty, deps);
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('set-cookie'), null);
  assert.match(res.headers.get('cache-control'), /no-store/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, LIVE_ENV.PROMO_API_URL + '/claims/redeem-click');
  assert.equal(calls[0].init.headers['X-Promo-Service-Key'], LIVE_ENV.PROMO_SERVICE_KEY);
  assert.deepEqual(JSON.parse(calls[0].init.body), { campaign: LIVE_ENV.PROMO_CAMPAIGN, reference: REFERENCE });
  const failed = await promoRedeemClick(request(), { ...deps, fetchImpl: async () => { throw new Error('offline'); } });
  assert.equal(failed.status, 503);
});

test('fault reports are live-only, same origin, closed labels, cookieless and throttled separately', async () => {
  const { promoFault } = require('../../.tmp/promo/lib/promo/handler');
  const calls = [];
  const deps = {
    config: live, production: true,
    fetchImpl: async (url, init) => { calls.push({ url, init }); return new Response(null, { status: 204 }); },
  };
  const request = (kind, origin = ORIGIN) => new Request(ORIGIN + '/api/promo/fault', {
    method: 'POST', headers: { origin, host: 'sismosmx.app', 'X-Promo-Fault': kind, cookie: PROMO_COOKIE + '=' + REFERENCE },
  });
  assert.equal((await promoFault(request('captcha'), { ...deps, config: promoConfig({ PROMO_MODE: 'demo' }) })).status, 404);
  assert.equal((await promoFault(request('landing', 'https://bad.test'), deps)).status, 403);
  assert.equal((await promoFault(request('fake code'), deps)).status, 400);
  assert.equal(calls.length, 0);
  const responses = await Promise.all(['captcha', 'landing', 'captcha', 'landing'].map((kind) => promoFault(request(kind), deps)));
  assert.ok(responses.every((r) => r.status === 204 && !r.headers.has('set-cookie')));
  assert.equal(calls.length, 2);
  assert.deepEqual(calls.map(({ init }) => JSON.parse(init.body)), [
    { campaign: LIVE_ENV.PROMO_CAMPAIGN, kind: 'captcha' },
    { campaign: LIVE_ENV.PROMO_CAMPAIGN, kind: 'landing' },
  ]);
  assert.ok(calls.every(({ url, init }) => url.endsWith('/faults') && !JSON.stringify(init).includes(REFERENCE)));
});

test('an unavailable verification service is distinct from a landing outage and cannot consume a code', async () => {
  const calls = [];
  const response = await promoPost(post(BODY), {
    config: live, production: true,
    fetchImpl: async (url) => { calls.push(url); throw new Error('offline'); },
  });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('X-Promo-Fault'), 'captcha');
  assert.equal(response.headers.get('set-cookie'), null);
  assert.deepEqual(await response.json(), { error: 'unavailable' });
  assert.deepEqual(calls, ['https://challenges.cloudflare.com/turnstile/v0/siteverify']);
  const upstreamFailure = upstream({ claim: () => json(503, { error: 'unavailable' }) });
  const unavailable = await promoPost(post(BODY), {
    config: live, production: true, fetchImpl: upstreamFailure.fetchImpl,
  });
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get('X-Promo-Fault'), null);
});

test('compact offer dates keep the exact Mexico City cutoff for each store', () => {
  assert.equal(shortDeadline('2027-01-01T06:00:00Z'), '1 ene 2027 · 00:00 CDMX');
  assert.equal(shortDeadline('2027-01-01T08:00:00Z'), '1 ene 2027 · 02:00 CDMX');
  assert.equal(shortDeadline('2027-01-01T05:59:00Z'), '31 dic 2026 · 23:59 CDMX');
});

test('live push invitation stays out of analytics, CAPTCHA, URLs and replies', async () => {
  const { parseInvitationFragment } = require('../../.tmp/promo/lib/promo/contract');
  const invitation = 'ab'.repeat(32);
  const fragment = '#invite=' + invitation;
  assert.equal(parseInvitationFragment(fragment), invitation);
  assert.equal(analyticsUrl(ORIGIN + '/promo?source=push' + fragment), ORIGIN + '/promo');
  for (const bad of [fragment.toUpperCase(), fragment + '&x', fragment.slice(1), fragment.slice(0, -1)]) {
    assert.equal(parseInvitationFragment(bad), undefined);
  }
  const body = { ...BODY, source: 'push', invitation };
  const net = upstream({ claim: () => json(200, { ...ASSIGNMENT, channel: 'push' }) });
  const deps = { config: live, fetchImpl: net.fetchImpl, production: true };
  for (const invalid of [
    { ...body, invitation: undefined }, { ...body, invitation: invitation.toUpperCase() },
    { ...body, store: 'ios' }, { ...body, source: 'telegram' }, { ...body, source: 'direct' },
  ]) assert.equal((await promoPost(post(invalid), deps)).status, 400);
  assert.equal(net.calls.length, 0);
  const response = await promoPost(post(body), deps);
  assert.equal(response.status, 200);
  assert.equal(JSON.parse(net.api()[0].init.body).invitation, invitation);
  assert.equal(net.calls.some(call => call.url.includes(invitation)), false);
  assert.equal(String(net.calls[0].init.body).includes(invitation), false);
  assert.equal((await response.text()).includes(invitation), false);
  const used = upstream({ claim: () => json(409, { error: 'invitation_unavailable', invitation }) });
  const conflict = await promoPost(post(body), { ...deps, fetchImpl: used.fetchImpl });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.headers.get('set-cookie'), null);
  assert.deepEqual(await conflict.json(), { error: 'invitation_unavailable' });
});

test('promo entry and coupon attribution use only closed channel and link labels', () => {
  const events = [];
  const send = (name, data) => events.push([name, data]);
  const channel = 'push';
  for (const kind of ['personal', 'missing', 'malformed', 'public']) {
    trackPromoEvent('promo_entry', { channel, link_kind: kind }, send);
  }
  const coupon = { channel, assignment_channel: 'telegram', store: 'android', state: 'coupon' };
  trackPromoEvent('promo_view', coupon, send);
  const click = { channel: 'telegram', entry_channel: channel, store: 'android' };
  trackPromoEvent('promo_redeem_click', click, send);
  trackPromoEvent('promo_entry', { channel, link_kind: 'ab'.repeat(32) }, send);
  trackPromoEvent('promo_entry', { channel, link_kind: 'personal', invitation: 'ab'.repeat(32) }, send);
  trackPromoEvent('promo_view', { ...coupon, assignment_channel: 'bad' }, send);
  trackPromoEvent('promo_redeem_click', { ...click, entry_channel: 'bad' }, send);
  assert.equal(events.length, 6);
  assert.deepEqual(events[4], ['promo_view', { campaign: 'navidad-2026', ...coupon }]);
  assert.deepEqual(events[5], ['promo_redeem_click', { campaign: 'navidad-2026', ...click }]);
});

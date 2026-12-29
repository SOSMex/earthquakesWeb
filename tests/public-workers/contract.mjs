import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../preview/read-only.mjs';
const feed = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson';
async function handle(req, ctx, fetcher, now) {
  const savedFetch = globalThis.fetch,
    savedNow = Date.now;
  try {
    globalThis.fetch = fetcher;
    Date.now = () => now;
    return await worker.fetch(req, {}, ctx);
  } finally {
    globalThis.fetch = savedFetch;
    Date.now = savedNow;
  }
}

const now = Date.parse('2027-01-01T03:00Z');
const event = {
  id: 'us123',
  properties: { place: 'Lugar <norte>, Mexico', mag: 4.3, type: 'earthquake', time: now - 3600000 },
  geometry: { type: 'Point', coordinates: [-100, 18, 11] },
};
const catalog = (features = [event], generated = now) =>
  Response.json({
    metadata: { generated, count: features.length, status: 200 },
    features,
    type: 'FeatureCollection',
  });
let reads = 0;
const run = (path, fn = catalog, method = 'GET', t = now) =>
  handle(
    new Request('https://preview.invalid' + path, {
      method,
      headers: { Cookie: 'private=not-forwarded' },
    }),
    { waitUntil() {} },
    async (url, opts) => {
      reads++;
      assert.equal(url, feed);
      assert.equal(opts.redirect, 'manual');
      assert.deepEqual(Object.keys(opts.headers), ['Accept']);
      return fn(opts.signal);
    },
    t,
  );
const ok = () => catalog();
test('SSR, local day, detail, links, OG, sitemap and read-only services', async () => {
  for (const path of [
    '/',
    '/sismos',
    '/sismos/hoy',
    '/sismos/us123',
    '/sitemap.xml',
    '/api/earthquakes/latest',
    '/api/earthquakes/detail?id=us123',
  ]) {
    const start = reads;
    const r = await run(path, ok);
    assert.equal(reads, start + 1);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('x-robots-tag'), /noindex/);
    assert.equal(r.headers.get('set-cookie'), null);
    const text = await r.text();
    assert.doesNotMatch(text, /not-forwarded|indexnow/i);
    if (path.startsWith('/api')) assert.equal(JSON.parse(text).source, 'USGS');
    else if (path === '/sitemap.xml')
      assert.match(text, /https:\/\/preview.invalid\/sismos\/us123/);
    else {
      assert.match(text, /2026-12-31 20:00/);
      assert.match(text, /og:image/);
      assert.match(text, /rel="canonical"/);
      assert.doesNotMatch(text, /<norte>/);
      assert.match(text, /id="geo"/);
    }
  }
});
test('reject private routes, unknown IDs and writes', async () => {
  const start = reads;
  for (const p of ['/promo', '/invite/fake', '/api/earthquakes/report-locations', '/event/123'])
    assert.equal((await run(p, ok)).status, 404);
  assert.equal((await run('/', ok, 'POST')).status, 405);
  assert.equal((await run('/api/earthquakes/detail?id=..', ok)).status, 400);
  assert.equal(reads, start);
  assert.equal((await run('/sismos/us987', ok)).status, 404);
});
test('separate empty, outage, stale, invalid and recovery', async () => {
  const empty = await run('/sismos/hoy', () => catalog([]));
  assert.equal(empty.status, 200);
  assert.match(await empty.text(), /No hay sismos/);
  for (const upstream of [
    () => Response.json({}, { status: 302 }),
    () => Response.json({}, { status: 429 }),
    () => Response.json({}),
    () => catalog([event, event]),
    () => catalog([], now - 1900000),
    () => {
      throw Error('offline');
    },
  ]) {
    const r = await run('/', upstream);
    assert.equal(r.status, 503);
    assert.equal(r.headers.get('retry-after'), '60');
    assert.equal(r.headers.get('cache-control'), 'private, no-store');
    assert.doesNotMatch(await r.text(), /No hay sismos/);
  }
  assert.equal((await run('/', ok)).status, 200);
});
test('actual timeout signal, successful cache hits and expiry', async () => {
  const pending = setTimeout(() => {}, 7500);
  try {
    const r = await run(
      '/sitemap.xml',
      (signal) =>
        new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
    );
    assert.equal(r.status, 503);
  } finally {
    clearTimeout(pending);
  }
  let entry;
  globalThis.caches = {
    default: {
      match: async () => entry?.clone(),
      put: async (k, r) => {
        entry = r;
      },
    },
  };
  const start = reads;
  assert.equal((await run('/', ok)).status, 200);
  assert.equal((await run('/sismos', ok, 'GET', now + 299999)).status, 200);
  assert.equal(reads, start + 1);
  assert.equal((await run('/', () => Response.json({}), 'GET', now + 300000)).status, 503);
  assert.equal((await run('/', ok, 'GET', now + 300001)).status, 200);
  assert.equal(reads, start + 3);
  delete globalThis.caches;
});

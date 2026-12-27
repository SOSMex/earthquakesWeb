import assert from 'node:assert/strict';
import { get } from 'node:http';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const node = 'http://127.0.0.1:46124';
const worker = 'http://127.0.0.1:46125';
const mock = 'http://127.0.0.1:46123';
const read = (base, path, options) => fetch(base + path, {
  redirect: 'manual', signal: AbortSignal.timeout(15000), ...options,
});
let failures = 0;
async function check(name, test) {
  try { await test(); console.log('PASS', name); }
  catch (error) {
    failures++;
    console.error('FAIL', name, error.message.slice(0, 140), error.stack?.split('\n').find(s => s.includes('check.mjs')));
  }
}
for (const base of [node, worker]) {
  console.log('Testing', base);
  for (const path of ['/', '/sismos', '/sismos/hoy', '/sismos/estadisticas', '/sismos/muestra-1',
    '/sitemap.xml', '/robots.txt', '/event/sample', '/invite/ABC234', '/join/invalid',
    '/promo', '/api/promo', '/calificar', '/descargar?utm_source=prueba&other=nope']) {
    await check(path, async () => {
      const response = await read(base, path);
      const body = await response.text();
      assert.equal(response.status, 200);
      assert(!body.includes('fixture-only'));
      if (['/', '/sismos', '/sitemap.xml'].includes(path)) assert(body.includes('muestra-1'));
      if (path === '/robots.txt') assert(body.includes('https://sismosmx.app/sitemap.xml'));
      if (path === '/event/sample') assert(body.includes('Simulacro'));
      if (path === '/sismos/muestra-1') assert(body.includes('Simulado'));
      if (['/', '/sismos', '/sismos/hoy', '/sismos/muestra-1'].includes(path)) {
        assert(body.includes('rel="canonical" href="https://sismosmx.app' + (path === '/' ? '' : path) + '"'));
        assert(body.includes('application/ld+json'));
      }
      if (path.startsWith('/descargar')) {
        assert(body.includes('utm_source%3Dprueba'));
        assert(body.includes('apps.apple.com'));
      }
      if (path === '/calificar') assert(body.includes('action=write-review'));
      if (['/promo', '/api/promo', '/join/invalid'].includes(path)) {
        assert.match(response.headers.get('cache-control') ?? '', /no-store/);
        assert.match(response.headers.get('x-robots-tag') ?? '', /noindex/);
        assert(!response.headers.has('set-cookie'));
        if (path.endsWith('promo')) assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
      }
    });
  }
  for (const file of ['assetlinks.json', 'apple-app-site-association']) {
    await check(file, async () => {
      const res = await read(base, '/.well-known/' + file);
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-type'), /^application\/json/);
      assert.equal(await res.text(), readFileSync('public/.well-known/' + file, 'utf8'));
    });
  }
  for (const [path, destination] of [['/earthquakes?utm_source=qa', '/sismos?utm_source=qa'], ['/sismos/detalle/muestra-1', '/sismos/muestra-1']]) {
    await check(path, async () => {
      const res = await read(base, path);
      assert.equal(res.status, 308);
      const url = new URL(res.headers.get('location'), base);
      assert.equal(url.pathname + url.search, destination);
    });
  }
  await check('canonical host redirect', async () => {
    const response = await new Promise((resolve, reject) => {
      const req = get(base + '/sismos?utm_source=qa', {
        headers: { host: 'www.sismosmx.app' }, signal: AbortSignal.timeout(5000),
      }, resolve);
      req.on('error', reject);
    });
    response.resume();
    assert.equal(response.statusCode, 308);
    assert.equal(response.headers.location, 'https://sismosmx.app/sismos?utm_source=qa');
  });
  await check('guard', async () => {
    assert.equal((await read(base, '/api/earthquakes/latest')).status, 403);
    const data = await (await read(base, '/api/earthquakes/latest?key=fixture-only')).json();
    assert.equal(data.data[0].token, 'muestra-1');
    assert.equal((await read(base, '/api/promo', { method: 'POST', headers: { origin: 'https://example.invalid' } })).status, 403);
  });
  await check('same-origin demo claim', async () => {
    const res = await read(base, '/api/promo', {
      method: 'POST', headers: { origin: base, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
      body: JSON.stringify({ source: 'telegram', store: 'android', termsVersion: 'demo', attemptId: crypto.randomUUID() }),
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('cache-control'), /no-store/);
    assert((await res.text()).includes('DEMO-'));
    assert(!res.headers.has('set-cookie'));
  });
  for (const path of ['/api/og/event/sample', '/api/og/earthquake/muestra-1', '/api/og/earthquake/missing']) {
    await check(path, async () => {
      const res = await read(base, path);
      assert.equal(res.status, 200);
      const png = Buffer.from(await res.arrayBuffer());
      assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
    });
  }
}

await check('local burst', async () => {
  const timings = [];
  const pages = ['/', '/sismos', '/sismos/hoy', '/sitemap.xml'];
  for (let round = 0; round < 8; round++) {
    await Promise.all(pages.map(async path => {
      const start = performance.now();
      const res = await read(worker, path);
      assert.equal(res.status, 200);
      assert((await res.text()).includes('muestra-1'));
      timings.push(performance.now() - start);
    }));
  }
  timings.sort((a, b) => a - b);
  console.log('loopback n=32 concurrency=4 p95(ms)', Math.round(timings[30]));
});

await check('time-based ISR', async () => {
  assert.equal(await (await read(mock, '/advance', { method: 'POST' })).json(), 2);
  await delay(62000);
  const pending = new Set(['/', '/sismos', '/sismos/hoy', '/sitemap.xml']);
  for (let i = 0; i < 10 && pending.size; i++) {
    await Promise.all([...pending].map(async path => {
      const response = await read(worker, path);
      assert.equal(response.status, 200);
      const body = await response.text();
      if (body.includes('muestra-2')) pending.delete(path);
      else assert(body.includes('muestra-1'));
    }));
    if (pending.size) await delay(1500);
  }
  assert.equal(pending.size, 0, 'Stale pages: ' + [...pending].join(', '));
});
assert.equal(failures, 0);

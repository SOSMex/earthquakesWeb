import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const ports = [46224, 46225];
if (process.argv.includes('--with-original')) ports.unshift(46227);
const origin = (port) => 'http://127.0.0.1:' + port;
const paths = ['/', '/sismos', '/sismos/hoy', '/sismos/a', '/sismos/estadisticas'];
const read = (port, path) =>
  fetch(origin(port) + path, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
const end = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Mexico_City',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());
const start = new Date(end + 'T12:00:00Z');
start.setUTCDate(start.getUTCDate() - 30);
const statistics =
  '/api/earthquakes/statistics?key=fixture-only&startDate=' +
  start.toISOString().slice(0, 10) +
  '&endDate=' +
  end;
const cases = [
  [statistics, 200],
  ['/robots.txt', 200],
  ['/sitemap.xml', 200],
  ['/.well-known/assetlinks.json', 200],
  ['/.well-known/apple-app-site-association', 200],
  ['/earthquakes', 308],
  ['/promo', 200],
  ['/api/earthquakes/latest', 403],
  ['/api/earthquakes/detail', 403],
  ['/api/earthquakes/statistics', 403],
  ['/api/earthquakes/latest?key=fixture-only', 200],
  ['/api/earthquakes/detail?key=fixture-only&id=a', 200],
];
for (const [path, status] of cases) {
  let reference;
  for (const port of ports) {
    const r = await read(port, path);
    const body = await r.text();
    console.log(port, path.split('?')[0], r.status);
    assert.equal(r.status, status);
    assert(!body.includes('fixture-only'));
    if (path === '/promo') {
      assert.match(r.headers.get('cache-control'), /no-store/);
      assert.match(r.headers.get('x-robots-tag'), /noindex/);
      assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
      continue;
    }
    if (status === 308) {
      assert.equal(new URL(r.headers.get('location'), origin(port)).pathname, '/sismos');
      continue;
    }
    if (path.startsWith('/.well-known/'))
      assert.match(r.headers.get('content-type'), /application\/json/);
    if (path === '/sitemap.xml') assert.match(body, /https:\/\/sismosmx.app\/sismos\/a/);
    if (path === statistics) assert.equal(JSON.parse(body).data.totalCount, 2);
    else if (path.includes('key=')) assert(body.includes('"token":"a"'));
    const normalized = body.replace(/>\s+</g, '><').trim();
    reference ??= normalized;
    assert.equal(normalized, reference);
  }
}
for (const port of [46224, 46225]) {
  const og = await read(port, '/api/og/earthquake/a');
  const png = Buffer.from(await og.arrayBuffer());
  assert.equal(og.status, 200);
  assert.match(og.headers.get('content-type'), /image\/png/);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  console.log(port, 'earthquake OG without map', png.length);
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
await mkdir('.tmp/parity', { recursive: true });
try {
  for (const width of [390, 1366]) {
    for (const path of paths) {
      let expected;
      for (const port of ports) {
        const page = await browser.newPage({
          viewport: { width, height: width === 390 ? 844 : 900 },
          timezoneId: 'America/Mexico_City',
          locale: 'es-MX',
          reducedMotion: 'reduce',
        });
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.name));
        await page.route('**/*', (route) => {
          const url = new URL(route.request().url());
          if (url.origin !== origin(port) || url.pathname.startsWith('/_vercel/'))
            return route.abort();
          return route.continue();
        });
        const result = await page.goto(origin(port) + path, {
          waitUntil: 'networkidle',
          timeout: 25000,
        });
        assert.equal(result.status(), 200);
        const source = await result.text();
        assert(source.includes('rel="canonical"'));
        assert(!source.includes('fixture-only'));
        const dom = await page.evaluate(() => ({
          title: document.title,
          canonical: document.querySelector('link[rel=canonical]')?.href,
          description: document.querySelector('meta[name=description]')?.content,
          og: document.querySelector('meta[property="og:image"]')?.content,
          schema: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) =>
            JSON.parse(s.textContent),
          ),
          headings: [...document.querySelectorAll('h1,h2,h3')].map((h) => h.textContent.trim()),
          links: [...document.querySelectorAll('a')].map((a) => a.getAttribute('href')),
          text: document.body.innerText.replace(/\s+/g, ' ').trim(),
        }));
        await page.screenshot({
          path: '.tmp/parity/' + [port, width, path.replaceAll('/', '_')].join('-') + '.png',
          animations: 'disabled',
        });
        console.log(
          port,
          width,
          path,
          dom.headings.length,
          dom.links.length,
          'browser errors',
          errors,
        );
        assert(dom.canonical && dom.title && dom.headings.length);
        assert.equal(errors.length, 0);
        expected ??= dom;
        assert.deepEqual(dom, expected);
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
}

// Measure upstream reads, independently of cache header names.
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function hit() {
  const response = await read(46225, '/');
  assert.equal(response.status, 200);
  assert((await response.text()).includes('CollectionPage'));
  console.log(
    'home',
    response.headers.get('cache-control'),
    response.headers.get('x-nextjs-cache'),
  );
}
const count = async () => Number(await (await read(46223, '/__test/latest-reads')).text());
await hit();
await wait(3000);
const before = await count();
await hit();
await wait(750);
const warm = await count();
console.log('latest reads', { before, warm });
assert.equal(warm, before);
await wait(61000);
await hit();
for (let i = 0; i < 20 && (await count()) === warm; i++) await wait(500);
const after = await count();
console.log('latest reads after TTL', { warm, after });
assert(after > warm, 'expected a catalog read after 60 s');

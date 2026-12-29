import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const work = process.argv[2];
const markers = Object.fromEntries(
  (await readFile(join(work, '.env'), 'utf8'))
    .trim()
    .split('\n')
    .map((line) => line.split('=')),
);
function clean(value) {
  for (const marker of Object.values(markers)) {
    assert(!value.includes(marker), 'test credential escaped its header');
  }
}
let files = 0;
async function scan(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await scan(path);
    else if (entry.isFile() && path !== join(work, '.env')) {
      clean(await readFile(path));
      files++;
    }
  }
}
if (process.argv.includes('--scan')) {
  for (const dir of ['.open-next', '.next', work]) await scan(dir);
  console.log(
    'PASS no runtime markers in',
    files,
    'files (including cache, logs, static assets and dry-run)',
  );
  process.exit(0);
}

const site = 'http://127.0.0.1:46225';
const control = async (mode = 'healthy') => {
  const r = await fetch('http://127.0.0.1:46223/__test/control?mode=' + mode);
  const seen = await r.json();
  clean(JSON.stringify(seen));
  assert(
    seen.every(
      (x) =>
        x.method === 'GET' &&
        !x.cookie &&
        !x.url.includes('key=') &&
        (x.url.startsWith('/api/sismos/info/') || x.url === '/EarthquakeEvent/abc'),
    ),
  );
  return seen;
};
async function hit(path, status, headers = {}) {
  const r = await fetch(site + path, {
    headers,
    redirect: 'manual',
    signal: AbortSignal.timeout(12000),
  });
  const body = await r.text();
  clean(body);
  clean(JSON.stringify([...r.headers]));
  assert.equal(r.status, status, path + ' returned ' + r.status + ' instead of ' + status);
  assert.match(r.headers.get('cache-control'), /no-store/);
  assert.match(r.headers.get('x-robots-tag'), /noindex/);
  if (status === 503) {
    assert(!body.includes('Simulado') && !body.includes('<loc>') && !body.includes('gateway'));
    assert(r.headers.get('retry-after'));
  }
  return { body, retry: r.headers.get('retry-after') };
}
const paths = ['/', '/sismos', '/sismos/hoy', '/sismos/a', '/sismos/estadisticas', '/sitemap.xml'];
const manifest = JSON.parse(await readFile('.next/prerender-manifest.json', 'utf8'));
for (const path of paths) assert(!manifest.routes[path], 'Unexpected catalog prerender: ' + path);
const valid = async (path) => {
  const { body } = await hit(path, 200);
  assert(
    body.includes(
      path === '/sitemap.xml'
        ? '/sismos/a'
        : path.includes('estadisticas')
          ? 'Total de sismos'
          : 'Simulado',
    ),
    path,
  );
  const reads = await control();
  assert.equal(
    reads.filter((x) => x.url.includes('/latest/')).length,
    path.includes('estadisticas') ? 0 : 1,
  );
  if (path === '/sismos/a') assert.equal(reads.filter((x) => x.url.includes('/detail/')).length, 1);
};
await control();
for (const path of paths) {
  await valid(path);
  for (const mode of ['forbidden', 'down', 'bad', 'ambiguous', 'timeout']) {
    await control(mode);
    const result = await hit(path, 503);
    assert.equal(result.retry, ['down', 'forbidden'].includes(mode) ? '7' : '2');
    const failed = await control();
    assert.equal(failed.length, 1);
    await valid(path);
  }
  console.log('PASS cold, error, recovery', path);
}
for (const [mode, path] of [
  ['empty-ambiguous', '/sitemap.xml'],
  ['echo', '/'],
  ['incomplete', '/sitemap.xml'],
  ['duplicate', '/sitemap.xml'],
  ['mixed', '/sismos/a'],
  ['mixed', '/sitemap.xml'],
  ['wrong-page', '/'],
  ['redirect', '/'],
  ['excess', '/'],
]) {
  await control(mode);
  assert.equal((await hit(path, 503)).retry, '2');
}
await control('fallback');
await hit('/sismos/a', 200);
await control();
await hit('/sismos/absent', 404);
await control('empty');
const empty = await hit('/sitemap.xml', 200);
assert.equal(empty.body.match(/<loc>/g).length, 7);
await control('zero');
assert.equal((await hit('/sitemap.xml', 200)).body.match(/<loc>/g).length, 7);
await control('long');
assert(
  (await hit('/', 200, { cookie: 'irrelevant=' + 'x'.repeat(3500) })).body.includes(
    'z'.repeat(20000),
  ),
);
await control();
await hit('/promo', 404);
await hit('/join/ignore', 404);
await hit('/api/earthquakes/latest', 403);
const auth = { 'X-Sismos-Key': markers.SELF_SECRET };
await hit('/api/earthquakes/latest', 403, { 'X-Sismos-Key': 'invalid' });
assert((await hit('/api/earthquakes/latest', 200, auth)).body.includes('"token":"a"'));
assert((await hit('/api/earthquakes/detail?id=a', 200, auth)).body.includes('"token":"a"'));
await hit('/api/earthquakes/detail?id=missing', 404, auth);
await hit('/api/earthquakes/report-stats?token=a', 200, auth);
await hit('/api/earthquakes/report-locations?token=a', 200, auth);
await hit('/api/earthquakes/event?id=abc', 200, auth);
await hit('/api/og/event/abc', 200);
const end = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Mexico_City',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());
const start = new Date(end + 'T12:00:00Z');
start.setUTCDate(start.getUTCDate() - 30);
await hit(
  '/api/earthquakes/statistics?startDate=' + start.toISOString().slice(0, 10) + '&endDate=' + end,
  200,
  auth,
);
await control('down');
await hit('/api/earthquakes/latest', 503, auth);
await hit('/api/earthquakes/detail?id=a', 503, auth);
await hit('/api/earthquakes/report-stats?token=a', 503, auth);
await hit('/api/earthquakes/report-locations?token=a', 503, auth);
await control();
await hit('/api/earthquakes/latest', 200, auth);
await Promise.all([hit('/sismos/a', 200), hit('/sismos/absent', 404)]);
console.log(
  'PASS absence, fallback, ambiguous data, redirection, bounded retry, large record and isolation',
);
await control('pages');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  for (const width of [390, 1366]) {
    const page = await browser.newPage({ viewport: { width, height: 850 }, locale: 'es-MX' });
    const actions = [];
    await page.route('**/*', (route) => {
      const q = route.request(),
        url = new URL(q.url());
      clean(q.url());
      if (url.origin !== site || url.pathname.startsWith('/_vercel/')) return route.abort();
      if (q.method() === 'POST' && (url.pathname !== '/sismos' || !q.headers()['next-action']))
        return route.abort();
      return route.continue();
    });
    page.on('response', (r) => {
      if (r.request().method() === 'POST') actions.push(r.status());
    });
    await page.goto(site + '/sismos', { waitUntil: 'networkidle' });
    for (const [label, id] of [
      ['Página siguiente', 'b'],
      ['Página anterior', 'a'],
    ]) {
      await page.getByRole('button', { name: label }).click({ timeout: 6000 });
      await page
        .locator('a[href="/sismos/' + id + '"]')
        .first()
        .waitFor({ state: 'attached', timeout: 6000 });
    }
    assert(actions.length >= 2 && actions.every((status) => status === 200));
    await page.close();
    console.log('PASS pagination', width, actions);
  }
} finally {
  await browser.close();
}
await control();

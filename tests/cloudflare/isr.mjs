import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

const paths = ['/', '/sismos', '/sismos/hoy', '/sitemap.xml'];
const waitUntil = time => delay(Math.max(0, time - Date.now()));

export async function checkExpiry(read, worker, mock, seeds) {
  // The R2 adapter uses uploaded as lastModified. Bracket every seeded page
  // instead of assuming compilation, startup and browser tests take zero time.
  assert(seeds.length >= paths.length && seeds.every(Number.isSafeInteger));
  const earliest = Math.min(...seeds) + 60000;
  const expiry = Math.max(...seeds) + 60000;
  assert(expiry - earliest < 2000, 'R2 seed spread too wide for a single burst');
  const counts = async () => (await (await read(mock, '/metrics')).json()).latest;
  const before = await counts();
  assert.equal(await (await read(mock, '/advance', { method: 'POST' })).json(), 2);

  async function sample(path) {
    const start = Date.now() - expiry;
    const t = performance.now();
    let result = 'failed';
    let status;
    try {
      const res = await read(worker, path);
      status = res.status;
      const body = await res.text();
      const old = body.includes('muestra-1');
      const fresh = body.includes('muestra-2');
      if (status === 200 && old !== fresh) result = fresh ? 'fresh' : 'stale';
    } catch (err) {
      status = err.name;
    }
    return { path, start, end: Date.now() - expiry, ms: Math.round(performance.now() - t), result, status };
  }
  const wave = (routes = paths) => Promise.all(routes.map(sample));
  const summarize = samples => {
    const sorted = samples.map(s => s.ms).sort((a, b) => a - b);
    const percentile = p => sorted[Math.ceil(p * sorted.length) - 1];
    const count = result => samples.filter(s => s.result === result).length;
    return {
      n: samples.length, stale: count('stale'), fresh: count('fresh'), failed: count('failed'),
      p50Ms: percentile(0.5), p95Ms: percentile(0.95), maxMs: sorted.at(-1),
    };
  };

  await waitUntil(earliest - 2000);
  const pre = await wave();
  console.log('ISR before expiry', JSON.stringify({ firstStartMs: pre[0].start, ...summarize(pre) }));
  assert(pre.every(s => s.end + expiry < earliest && s.result === 'stale'), 'missed pre-expiry baseline');
  assert.deepEqual(await counts(), before, 'unexpected refresh before expiry');

  await waitUntil(expiry + 100);
  const burst = [];
  for (let round = 0; round < 4; round++) burst.push(...await wave([...paths, ...paths]));
  const probes = [];
  for (let i = 0; i < 10; i++) {
    await delay(i === 0 ? 300 : 1000);
    const batch = await wave();
    probes.push(...batch);
    if (batch.every(s => s.result === 'fresh')) break;
  }
  const after = await counts();
  const calls = Object.fromEntries(Object.entries(after)
    .map(([path, count]) => [path, count - (before[path] ?? 0)]).filter(([, delta]) => delta));
  const total = Object.values(calls).reduce((sum, value) => sum + value, 0);
  const samples = [...burst, ...probes];
  const firstFreshMs = Object.fromEntries(paths.map(path => [path,
    Math.min(...samples.filter(s => s.path === path && s.result === 'fresh').map(s => s.end)),
  ]));
  console.log('ISR expiry', JSON.stringify({
    seedSpreadMs: expiry - earliest, firstStartMs: burst[0].start, concurrency: 8,
    burst: summarize(burst), probes: summarize(probes), firstFreshMs, upstream: { total, calls },
    failures: samples.filter(s => s.result === 'failed'),
  }));
  assert(burst[0].start >= 0 && burst[0].start < 1000, 'missed expiry burst');
  assert(samples.every(s => s.result !== 'failed'), 'invalid or failed ISR response');
  assert(probes.slice(-paths.length).every(s => s.result === 'fresh'), 'stale after recovery window');
  assert(total > 0 && total <= 8, 'unexpected latest API fan-out');
}

// Node 24, Linux. Next handles the HTTP routes. Run the real page loaders against them.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const ts = require('typescript');

const baseline = process.argv.includes('--baseline');
const row = {
  token: 'demo-1', magnitud: 4.1, fecha: '2026-12-26T05:50:00Z',
  detalles: '1 km de Simulado, GRO', laltitud: '16.4', longitud: '-99.7',
};
const calls = [];
let mode = 'ok';
let app;

const origin = http.createServer((req, res) => {
  const list = req.url.startsWith('/api/sismos/info/latest/');
  calls.push(list ? 'latest' : 'detail');
  assert.equal(req.headers['x-apikey'], 'fixture-upstream');
  assert.equal(req.headers['if-none-match'], undefined);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'private, no-store');
  function reply(status, data) {
    res.statusCode = status;
    res.end(JSON.stringify(data));
  }
  if (mode.startsWith('mixed') && !list) return reply(404, { message: 'Earthquake not found' });
  if (mode === 'timeout') {
    const timer = setTimeout(() => res.destroy(), 5000);
    res.on('close', () => clearTimeout(timer));
    return;
  }
  if (mode === 'error') {
    res.setHeader('Retry-After', '7');
    return reply(503, { error: 'catalog_unavailable', debug: 'private-marker' });
  }
  if (mode === 'malformed') return reply(200, { error: 'broken' });
  if (mode === 'gateway') return reply(404, { message: 'Unknown route' });
  if (mode === 'missing' || (mode === 'fallback' && !list)) {
    return reply(404, { message: list ? 'No earthquakes found' : 'Earthquake not found' });
  }
  if (mode === 'beyond' && list) {
    return reply(404, { message: 'No earthquakes found for the specified page' });
  }
  res.setHeader('ETag', 'W/"origin-only"');
  if (!list) return reply(200, row);
  const [limit, page] = req.url.split('/').slice(-2).map(Number);
  const pagination = { page, limit, totalPages: 2, hasNext: page < 2, total: limit + 1 };
  const other = { ...row, token: 'demo-2', detalles: '2 km de Otra, GRO' };
  let earthquakes = page === 1 ? [row] : [other];
  if (mode === 'mixedDate') earthquakes = [other, { ...row, fecha: 'invalid' }];
  if (mode === 'mixedCoords') earthquakes = [other, { ...row, laltitud: 'bad' }];
  if (mode === 'wrongPage') Object.assign(pagination, { page: 2, hasNext: false });
  if (mode === 'missingNext') delete pagination.hasNext;
  if (mode === 'inconsistentNext') pagination.hasNext = false;
  if (mode === 'stringNext') pagination.hasNext = 'true';
  if (mode === 'uiFailure' && page === 2) return reply(503, { error: 'catalog_unavailable' });
  return reply(200, { earthquakes, pagination });
});

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}

async function startNext() {
  assert(!fs.readdirSync('.').some(f => f.startsWith('.env')), 'use a clean checkout');
  const target = await listen(origin);
  const reserve = http.createServer();
  const base = await listen(reserve);
  await new Promise(resolve => reserve.close(resolve));
  app = spawn(process.execPath, [
    require.resolve('next/dist/bin/next'), 'dev', '-H', '127.0.0.1', '-p', new URL(base).port,
  ], {
    detached: true, stdio: 'ignore',
    env: {
      PATH: process.env.PATH, HOME: process.env.HOME, NEXT_TELEMETRY_DISABLED: '1',
      API_URL: base, DATA_API_URL: target, MONITOR_ALERTS_URL: target,
      SELF_SECRET: 'fixture-web', DATA_API_KEY: 'fixture-upstream', PROMO_MODE: 'demo',
      npm_config_offline: 'true', NEXT_FONT_GOOGLE_MOCKED_RESPONSES: path.resolve(__dirname, 'fonts.cjs'),
    },
  });
  for (let i = 0; i < 120; i++) {
    assert.equal(app.exitCode, null, 'Next process exited');
    const response = await fetch(base + '/api/earthquakes/latest', {
      redirect: 'error', signal: AbortSignal.timeout(20000),
    }).catch(() => null);
    if (response) {
      assert.equal(response.status, 403);
      return base;
    }
    await wait(250);
  }
  throw Error('Next startup failed');
}

function loadPage(base) {
  process.env.API_URL = base;
  process.env.SELF_SECRET = 'fixture-web';
  delete process.env.INDEXNOW_KEY;
  const nativeFetch = global.fetch;
  global.fetch = (url, options) => {
    assert.equal(new URL(url).origin, base);
    if (!baseline) assert.equal(options.cache, 'no-store');
    return nativeFetch(url, { ...options, redirect: 'error' });
  };
  // Narrow the config barrel to avoid importing UI widgets into the Node test process.
  const root = path.resolve('src');
  const aliases = { '@/services': 'services/index', '@/config': 'config/api' };
  require('node:module').registerHooks({
    resolve(id, context, next) {
      if (id.startsWith('@/')) return next(path.join(root, (aliases[id] || id.slice(2)) + '.ts'), context);
      if (id.startsWith('.') && context.parentURL?.endsWith('.ts')) return next(id + '.ts', context);
      return next(id, context);
    },
    load(url, context, next) {
      if (!url.endsWith('.ts')) return next(url, context);
      const source = ts.transpileModule(fs.readFileSync(new URL(url), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
      }).outputText;
      return { format: 'commonjs', source, shortCircuit: true };
    },
  });
  return require(path.join(root, 'lib/earthquake-page.ts'));
}

async function run() {
  const base = await startNext();
  const httpFetch = global.fetch;
  const page = loadPage(base);
  const detail = () => page.loadEarthquakeByPublicId('demo-1');
  const list = () => page.loadRecentEarthquakes(25);
  const names = ['latest', 'detail'];
  async function request(name, key = 'fixture-web') {
    const res = await httpFetch(base + '/api/earthquakes/' + name + '?key=' + key + '&id=demo-1&limit=25&page=1', {
      headers: { 'If-None-Match': 'W/"client-only"' }, signal: AbortSignal.timeout(20000), redirect: 'error',
    });
    const body = await res.json().catch(() => ({}));
    if (key === 'fixture-web' && !baseline) {
      assert.match(res.headers.get('cache-control') || '', /private.*no-store/);
      assert(!res.headers.has('etag'));
      assert.doesNotMatch(JSON.stringify(body), /private-marker|fixture-web|fixture-upstream/);
    }
    return [res.status, res.headers.get('retry-after'), body];
  }

  for (const name of names) assert.equal((await request(name, 'wrong'))[0], 403);
  assert.equal(calls.length, 0);
  for (const scenario of ['ok', 'missing', 'error', 'timeout', 'recovery']) {
    mode = scenario;
    const start = Date.now();
    const pair = await Promise.all(names.map(name => request(name)));
    const statuses = pair.map(p => p[0]);
    console.log(mode, statuses, 'retry', pair.map(p => p[1]), 'ms', Date.now() - start);
    if (mode === 'ok' || mode === 'recovery') {
      assert.deepEqual(statuses, [200, 200]);
      assert.deepEqual(pair[0][2], { data: [row], pagination: { current: 1, next: 2, total: 2 } });
      assert.deepEqual(pair[1][2], { data: row });
      assert.equal((await detail()).id, row.token);
      assert.equal((await list()).length, 1);
    } else if (baseline) {
      assert.deepEqual(statuses, mode === 'timeout' ? [500, 500] : [500, 200]);
      if (mode === 'error') {
        assert.equal(await detail(), null);
        assert.deepEqual(await list(), []);
      }
    } else if (mode === 'missing') {
      assert.deepEqual(statuses, [404, 404]);
      assert.equal(await detail(), null);
      assert.deepEqual(await list(), []);
    } else {
      assert.deepEqual(statuses, [503, 503]);
      assert.deepEqual(pair.map(p => p[1]), mode === 'error' ? ['7', '7'] : ['2', '2']);
      const count = calls.length;
      await Promise.all([assert.rejects(detail(), /catalog_unavailable/), assert.rejects(list(), /catalog_unavailable/)]);
      assert.equal(calls.length - count, 2, 'an outage must not trigger a detail fallback');
    }
  }
  if (!baseline) {
    for (const scenario of ['mixedDate', 'mixedCoords', 'wrongPage', 'missingNext', 'inconsistentNext', 'stringNext']) {
      mode = scenario;
      const [status, retry] = await request('latest');
      assert.equal(status, 503, scenario);
      assert.equal(retry, '2');
      await assert.rejects(list(), /catalog_unavailable/);
      if (scenario.startsWith('mixed')) {
        const before = calls.length;
        await assert.rejects(detail(), /catalog_unavailable/);
        assert.deepEqual(calls.slice(before), ['detail', 'latest']);
      }
      console.log('PASS', scenario);
    }
    // Exercise the loader independently of the new proxy during a mixed-version rollout.
    const fetchLoopback = global.fetch;
    mode = 'mixedDate';
    try {
      global.fetch = (url, init) => {
        if (new URL(url).pathname !== '/api/earthquakes/latest') return fetchLoopback(url, init);
        return Promise.resolve(Response.json({
          data: [{ ...row, token: 'demo-2' }, { ...row, fecha: 'invalid' }],
          pagination: { current: 1, next: null, total: 1 },
        }));
      };
      await assert.rejects(detail(), /catalog_unavailable/);
      console.log('PASS loader rejects a partial fallback from an older proxy');
    } finally {
      global.fetch = fetchLoopback;
    }
    mode = 'beyond';
    assert.equal((await request('latest'))[0], 404);
    mode = 'fallback';
    assert.equal((await detail()).id, row.token);
    for (const scenario of ['gateway', 'malformed']) {
      mode = scenario;
      for (const name of names) assert.equal((await request(name))[0], 503);
      await assert.rejects(detail(), /catalog_unavailable/);
    }
  }
  if (!baseline && process.argv.includes('--browser')) {
    await require('./pagination.cjs')(base, nextMode => { mode = nextMode; });
  }
  console.log('PASS', baseline ? 'baseline reproduction' : 'candidate contract', 'origin calls', calls.length);
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  if (app?.pid && app.exitCode === null) process.kill(-app.pid, 'SIGTERM');
  origin.close();
  origin.closeAllConnections();
});

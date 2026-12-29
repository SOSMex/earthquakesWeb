import { Buffer } from 'node:buffer';
import { timingSafeEqual } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import next from '../.open-next/worker.js';
import { createCatalog } from './catalog';
import { statisticsPeriod } from '../src/lib/quake-metadata';
import { earthquakePublicId } from '../src/services/earthquakes/helpers';

// Capture native fetch before Next installs its fetch cache and logging hooks.
const send = globalThis.fetch.bind(globalThis);
const storage = new AsyncLocalStorage();
Object.defineProperty(globalThis, 'sismosCatalog', { get: () => storage.getStore() });

const privacy = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};
const limits = new Map([
  ['/', 20],
  ['/sismos', 25],
  ['/sismos/hoy', 50],
  ['/sitemap.xml', 50],
]);

// Resolve essential reads before Next starts streaming. The renderer consumes the
// same request-scoped promises, including the compatibility fallback for details.
async function prepare(path, catalog) {
  if (limits.has(path)) await catalog.latest(limits.get(path), 1);
  else if (path === '/sismos/estadisticas') {
    const { start, end } = statisticsPeriod();
    await catalog.statistics(start, end);
  } else if (/^\/sismos\/[^/]+$/.test(path)) {
    const id = decodeURIComponent(path.slice('/sismos/'.length));
    const detail = await catalog.detail(id);
    if (!detail.data) {
      const { data } = await catalog.latest(50, 1);
      catalog.state.absent = !data.some((row) => earthquakePublicId(row) === id);
    }
    if (!catalog.state.absent) await catalog.latest(40, 1);
  }
}

function unavailable(retry, apiResponse = false) {
  const init = { status: 503, headers: { ...privacy, 'Retry-After': String(retry || 2) } };
  return apiResponse
    ? Response.json({ error: 'catalog_unavailable' }, init)
    : new Response('Servicio temporalmente no disponible', init);
}

// The original guarded read endpoints are optional on this isolated target.
// No SELF_SECRET is needed for SSR. Operator checks use a header, never a query.
async function api(request, env, catalog, path) {
  const provided = Buffer.from(request.headers.get('X-Sismos-Key') || '');
  const expected = Buffer.from(env.SELF_SECRET || '');
  if (
    !expected.length ||
    expected.length !== provided.length ||
    !timingSafeEqual(expected, provided)
  ) {
    return Response.json({ message: 'Access Denied' }, { status: 403, headers: privacy });
  }
  const params = new URL(request.url).searchParams;
  const json = (value, status = 200) => Response.json(value, { status, headers: privacy });
  if (request.method !== 'GET') return json({}, 405);
  const id = params.get('id') || '';
  const token = params.get('token') || '';
  switch (path) {
    case '/api/earthquakes/latest':
      return json(
        await catalog.latest(Number(params.get('limit') || 10), Number(params.get('page') || 1)),
      );
    case '/api/earthquakes/detail': {
      const result = await catalog.detail(id);
      return json(result, result.data ? 200 : 404);
    }
    case '/api/earthquakes/statistics':
      return json(await catalog.statistics(params.get('startDate'), params.get('endDate')));
    case '/api/earthquakes/report-locations':
    case '/api/earthquakes/report-stats':
      return token
        ? json({ data: await catalog.report(token, path.endsWith('locations'), false) })
        : json({ data: null }, 400);
    case '/api/earthquakes/event': {
      const res = await catalog.event(id);
      if (res.status === 404) return json({ data: null }, 404);
      return res.ok ? json({ data: await res.json() }) : unavailable(2, true);
    }
    default:
      return json({}, 404);
  }
}

export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname.replace(/\/$/, '') || '/';
    // This isolated target must never validate live invitations or send telemetry.
    if (/^\/(?:_vercel|join|invite|promo|api\/promo)(?:\/|$)/.test(path)) {
      return new Response(null, {
        status: 404,
        headers: { ...privacy, 'Referrer-Policy': 'no-referrer' },
      });
    }
    const catalog = createCatalog(env, send);
    return storage.run(catalog, async () => {
      try {
        if (path.startsWith('/api/earthquakes/')) return await api(request, env, catalog, path);
        if (request.method === 'GET' || request.method === 'HEAD') await prepare(path, catalog);
        // Pass only explicitly allowed bindings. Do not expose origin keys to process.env.
        const response = await next.fetch(request, { ASSETS: env.ASSETS, IMAGES: env.IMAGES }, ctx);
        if (catalog.state.retry) return unavailable(catalog.state.retry);
        const headers = new Headers(response.headers);
        for (const [name, value] of Object.entries(privacy)) headers.set(name, value);
        const status = catalog.state.absent && !request.headers.has('rsc') ? 404 : response.status;
        return new Response(response.body, { status, headers });
      } catch {
        return unavailable(catalog.state.retry, path.startsWith('/api/earthquakes/'));
      }
    });
  },
};

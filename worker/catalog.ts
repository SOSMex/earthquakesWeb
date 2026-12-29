import { earthquakePublicId, parseEarthquakes } from '../src/services/earthquakes/helpers';
import { isPublicEventId } from '../src/lib/family-links';

type Bindings = {
  DATA_API_URL?: string;
  DATA_API_KEY?: string;
  MONITOR_ALERTS_URL?: string;
  MONITOR_ALERTS_API_KEY?: string;
};

const validToken = (value: string) =>
  typeof value === 'string' &&
  /^[a-zA-Z0-9._~-]{1,120}$/.test(value) &&
  value !== '.' &&
  value !== '..';

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('Invalid catalog response');
}

function validRow(row: Record<string, unknown>) {
  if (!row || typeof row !== 'object') return false;
  const { fecha, magnitud } = row;
  const coordinate = (v: unknown, bound: number) =>
    ['string', 'number'].includes(typeof v) &&
    Number.isFinite(Number(v)) &&
    Number(v) !== 0 &&
    Math.abs(Number(v)) <= bound;
  const id = earthquakePublicId(row);
  const token = row.token ?? row.id;
  if (
    !token ||
    !validToken(id) ||
    ['hoy', 'estadisticas'].includes(id) ||
    !coordinate(row.laltitud, 90) ||
    !coordinate(row.longitud, 180) ||
    !['string', 'number'].includes(typeof magnitud) ||
    !Number.isFinite(Number(magnitud)) ||
    Number(magnitud) <= 0 ||
    typeof fecha !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,7})?Z$/.test(fecha)
  )
    return false;
  const [parsed] = parseEarthquakes([row]);
  return !!parsed && parsed.isoDate.slice(0, 19) === fecha.slice(0, 19);
}

function retrySeconds(value: string | null) {
  const seconds = Number(value);
  return Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 60 ? seconds : 2;
}

// Called once per inbound request. No cross-request data, auth, URL or error cache.
export function createCatalog(env: Bindings, send: typeof fetch) {
  const pending = new Map<string, Promise<Response>>();
  const state = { retry: 0, absent: false };
  function read(path: string, monitor = false) {
    const existing = pending.get(path);
    if (existing) return existing;
    const base = monitor ? env.MONITOR_ALERTS_URL : env.DATA_API_URL;
    const key = monitor ? env.MONITOR_ALERTS_API_KEY : env.DATA_API_KEY;
    check(base && key);
    const url = new URL(base);
    check(url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1'));
    check(!url.search && !url.hash && !url.username && !url.password);
    const task = send(base.replace(/\/$/, '') + path, {
      redirect: 'manual',
      signal: AbortSignal.timeout(3000),
      headers: { [monitor ? 'X-Api-Key' : 'X-ApiKey']: key },
    }).then(async (response) => {
      // Reject redirects and never echo provider errors or credentials.
      if (response.status !== 200 && response.status !== 404) return response;
      check(
        response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ===
          'application/json',
      );
      const text = await response.text();
      check(!text.includes(key));
      return new Response(text, { status: response.status });
    });
    pending.set(path, task);
    return task;
  }

  // Only expose validated values to Next. Keep provider errors out of logs and HTML.
  async function required<T>(path: string, decode: (status: number, body: any) => T): Promise<T> {
    try {
      const response = await read('/api/sismos/info/' + path);
      if (response.status !== 200 && response.status !== 404) {
        state.retry = retrySeconds(response.headers.get('Retry-After'));
        throw new Error();
      }
      const body = await response.clone().json();
      check(body && typeof body === 'object' && body.error == null && body.success !== false);
      if (response.status === 404) check(Object.keys(body).length === 1);
      return decode(response.status, body);
    } catch {
      state.retry ||= 2;
      throw new Error('Catalog unavailable');
    }
  }

  async function latest(limit: number, page: number) {
    check(Number.isSafeInteger(limit) && limit >= 1 && limit <= 50);
    check(Number.isSafeInteger(page) && page >= 1 && page <= 2147483647);
    return required(`latest/${limit}/${page}`, (status, body) => {
      if (status === 404) {
        check(
          body?.message === 'No earthquakes found' ||
            (page > 1 && body?.message === 'No earthquakes found for the specified page'),
        );
        return { data: [], pagination: { current: page, next: null, total: 0 } };
      }
      const { earthquakes: rows, pagination: p } = body;
      if (
        Array.isArray(rows) &&
        rows.length === 0 &&
        page === 1 &&
        p?.total === 0 &&
        p.page === 1 &&
        p.limit === limit &&
        p.totalPages === 0 &&
        p.hasNext === false &&
        p.hasPrevious === false
      ) {
        return { data: [], pagination: { current: 1, next: null, total: 0 } };
      }
      check(
        Array.isArray(rows) &&
          rows.length > 0 &&
          rows.length <= limit &&
          rows.every(validRow) &&
          new Set(rows.map(earthquakePublicId)).size === rows.length &&
          p?.page === page &&
          Number.isSafeInteger(p.totalPages) &&
          p.totalPages >= page &&
          p.hasNext === page < p.totalPages &&
          (p.total === undefined ||
            (Number.isSafeInteger(p.total) &&
              p.totalPages === Math.ceil(p.total / limit) &&
              rows.length === Math.min(limit, p.total - (page - 1) * limit))) &&
          (p.limit === undefined || p.limit === limit) &&
          (p.hasPrevious === undefined || p.hasPrevious === page > 1),
      );
      return {
        data: rows,
        pagination: { current: page, next: p.hasNext ? page + 1 : null, total: p.totalPages },
      };
    });
  }

  async function detail(id: string) {
    check(validToken(id));
    return required(`detail/${id}`, (status, body) => {
      if (status === 404) {
        check(body?.message === 'Earthquake not found');
        return { data: null };
      }
      check(validRow(body) && earthquakePublicId(body) === id);
      return { data: body };
    });
  }

  async function statistics(startDate: string, endDate: string) {
    const dates = [startDate, endDate];
    check(dates.every((v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)));
    return required(`statistics?${new URLSearchParams({ startDate, endDate })}`, (status, body) => {
      check(
        status === 200 && Number.isSafeInteger(body?.data?.totalCount) && body.data.totalCount >= 0,
      );
      return body;
    });
  }

  async function report(token: string, locations: boolean, optional = true) {
    if (!validToken(token)) return null;
    try {
      const suffix = locations ? `earthquake/${token}/locations` : token;
      const res = await read(`/api/sismos/info/reports/${suffix}`);
      if (!res.ok) {
        if (!optional) state.retry = retrySeconds(res.headers.get('Retry-After'));
        throw new Error('Report unavailable');
      }
      const body = await res.clone().json();
      return locations ? body?.data ?? null : body;
    } catch {
      if (!optional) throw new Error('Report unavailable');
      return null;
    }
  }

  async function event(id: string) {
    check(isPublicEventId(id));
    return (await read(`/EarthquakeEvent/${id}`, true)).clone();
  }

  return { state, latest, detail, statistics, report, event };
}

export type Catalog = ReturnType<typeof createCatalog>;

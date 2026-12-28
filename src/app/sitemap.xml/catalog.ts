import { earthquakePublicId } from '@/services/earthquakes/helpers';

const LIMIT = 50;
export type Observation = { id: string; magnitude: number; isoDate: string };
type Result = { ok: true; rows: Observation[] } | { ok: false; retry: string };

function unavailable(hint: string | null = null): Result {
  const valid = hint && (/^\d{1,8}$/.test(hint)
    || (!Number.isNaN(Date.parse(hint)) && new Date(hint).toUTCString() === hint));
  return { ok: false, retry: valid ? hint : '2' };
}

function coordinate(value: unknown, max: number) {
  if (typeof value !== 'number'
    && !(typeof value === 'string' && /^[+-]?\d+(?:\.\d+)?$/.test(value.trim()))) return false;
  const n = Number(value);
  return Number.isFinite(n) && n !== 0 && Math.abs(n) <= max;
}

function observation(row: Record<string, unknown>): Observation | null {
  if (!row || typeof row !== 'object') return null;
  const { token, id, fecha, magnitud } = row;
  // Match the public detail ID policy. A nullable token may fall back to a database ID.
  if (token != null && typeof token !== 'string') return null;
  if (token?.trim() && !/[A-Za-z0-9._~]/.test(token)) return null;
  if (!token?.trim() && !(typeof id === 'number' && Number.isSafeInteger(id) && id > 0)) return null;
  if (typeof magnitud !== 'number' || !Number.isFinite(magnitud) || magnitud <= 0
    || !coordinate(row.laltitud, 90) || !coordinate(row.longitud, 180)) return null;
  if (typeof fecha !== 'string'
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,7})?Z$/.test(fecha)) return null;
  const date = new Date(fecha);
  if (!Number.isFinite(date.getTime())) return null;
  const isoDate = date.toISOString();
  if (isoDate.slice(0, 19) !== fecha.slice(0, 19)) return null;

  const publicId = earthquakePublicId(row);
  if (['.', '..', 'hoy', 'estadisticas'].includes(publicId)) return null;
  return { id: publicId, magnitude: magnitud, isoDate };
}

function firstPage(body: {
  error?: unknown;
  success?: unknown;
  earthquakes?: unknown;
  pagination?: Record<string, unknown>;
}): Result {
  const { earthquakes, pagination: p } = body;
  if (body.error != null || body.success === false) return unavailable();
  if (!Array.isArray(earthquakes) || !p || p.page !== 1 || p.limit !== LIMIT
    || typeof p.total !== 'number' || !Number.isSafeInteger(p.total) || p.total < 0
    || p.totalPages !== Math.ceil(p.total / LIMIT) || p.hasNext !== (p.total > LIMIT)
    || p.hasPrevious !== false || earthquakes.length !== Math.min(p.total, LIMIT)) {
    return unavailable();
  }
  // Dropping even one malformed row could hide an eligible detail URL.
  const rows = earthquakes.map(observation).filter((q): q is Observation => q !== null);
  if (rows.length !== earthquakes.length || new Set(rows.map((q) => q.id)).size !== rows.length) {
    return unavailable();
  }
  return { ok: true, rows };
}

export async function readSitemapCatalog(): Promise<Result> {
  const base = process.env.DATA_API_URL;
  const key = process.env.DATA_API_KEY;
  if (!base || !key) return unavailable();
  try {
    const response = await fetch(`${base}/api/sismos/info/latest/${LIMIT}/1`, {
      headers: { Accept: 'application/json', 'X-ApiKey': key },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(3000),
    });
    if (response.status !== 200 && response.status !== 404) {
      return unavailable(response.headers.get('Retry-After'));
    }
    const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
    if (type !== 'application/json') return unavailable();
    const body = await response.json();
    if (response.status === 404) {
      // Only the origin's explicit empty-year response establishes absence on page one.
      return body?.message === 'No earthquakes found' && Object.keys(body).length === 1
        ? { ok: true, rows: [] } : unavailable();
    }
    return firstPage(body);
  } catch {
    return unavailable();
  }
}

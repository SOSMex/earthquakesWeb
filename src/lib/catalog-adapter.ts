import { parseEarthquakes } from '@/services/earthquakes/helpers';

const privateHeaders = { 'Cache-Control': 'private, no-store' };

function unavailable(retry: string | null = null) {
  const valid = retry && (/^\d{1,8}$/.test(retry)
    || (!Number.isNaN(Date.parse(retry)) && new Date(retry).toUTCString() === retry));
  return Response.json({ error: 'catalog_unavailable' }, {
    status: 503,
    headers: { ...privateHeaders, 'Retry-After': valid ? retry : '2' },
  });
}

export function invalidCatalogRequest() {
  return Response.json({ error: 'invalid_request' }, { status: 400, headers: privateHeaders });
}

type CatalogRequest =
  | { kind: 'latest'; limit: number; page: number }
  | { kind: 'detail'; id: string };

export async function readCatalog(request: CatalogRequest) {
  const { kind } = request;
  const suffix = kind === 'latest' ? `${request.limit}/${request.page}` : encodeURIComponent(request.id);
  const base = process.env.DATA_API_URL;
  const key = process.env.DATA_API_KEY;
  if (!base || !key) return unavailable();
  try {
    const response = await fetch(`${base}/api/sismos/info/${kind}/${suffix}`, {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(3000),
      headers: { 'Content-Type': 'application/json', 'X-ApiKey': key },
    });
    // Only documented origin bodies establish absence. Gateway 404s are ambiguous.
    if (response.status === 404) {
      const { message } = await response.json();
      const known = kind === 'detail' ? message === 'Earthquake not found'
        : message === 'No earthquakes found' || message === 'No earthquakes found for the specified page';
      if (!known) return unavailable();
      return Response.json({ error: 'catalog_not_found' }, { status: 404, headers: privateHeaders });
    }
    if (response.status === 400) return invalidCatalogRequest();
    if (response.status !== 200) return unavailable(response.headers.get('Retry-After'));

    const body = await response.json();
    if (kind === 'detail') {
      if (!parseEarthquakes([body]).length) return unavailable();
      return Response.json({ data: body }, { headers: privateHeaders });
    }
    const { earthquakes: rows, pagination: p } = body;
    // A single discarded row might be the requested detail in the fallback list.
    if (!Array.isArray(rows) || !rows.length || rows.length > request.limit
      || parseEarthquakes(rows).length !== rows.length
      || p?.page !== request.page
      || !Number.isSafeInteger(p.totalPages) || p.totalPages < p.page
      || p.hasNext !== (p.page < p.totalPages)
      || (p.limit !== undefined && p.limit !== request.limit)
      || (p.hasPrevious !== undefined && p.hasPrevious !== (p.page > 1))) return unavailable();
    return Response.json({
      data: rows,
      pagination: {
        current: p.page,
        next: p.hasNext ? p.page + 1 : null,
        total: p.totalPages,
      },
    }, { headers: privateHeaders });
  } catch {
    // Never expose origin URLs, credentials or error bodies.
    return unavailable();
  }
}

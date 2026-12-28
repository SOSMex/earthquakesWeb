// Only imported by the loopback SEO fixture. No control path is added to the app.
let mode = 'cold';
let reads = 0;
let invalid = 0;

function catalog(res) {
  const reply = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  };
  if (mode === 'timeout') {
    const timer = setTimeout(() => res.destroy(), 6000);
    res.on('close', () => clearTimeout(timer));
    return;
  }
  if (mode === 'disconnect') return res.destroy();
  if (mode === 'redirect') {
    res.writeHead(302, { Location: '/api/sismos/info/latest/50/1' });
    return res.end();
  }
  if (mode === 'badJson') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end('{');
  }
  if (mode === 'empty') return reply(404, { message: 'No earthquakes found' });
  if (mode === 'gateway') return reply(404, { message: 'Unknown route' });
  if (mode === 'wrongMiss') return reply(404, { message: 'No earthquakes found for the specified page' });
  if (mode === 'ambiguous') return reply(404, { message: 'No earthquakes found', error: 'private-marker' });
  if (mode === 'dateRetry') {
    res.setHeader('Retry-After', 'Wed, 21 Oct 2037 07:28:00 GMT');
    return reply(503, {});
  }
  if (mode === 'outage' || mode === 'rate' || mode === 'invalidRetry') {
    res.setHeader('Retry-After', mode === 'invalidRetry' ? 'later' : '7');
    return reply(mode === 'rate' ? 429 : 503, { error: 'private-marker' });
  }
  if (mode === 'errorEnvelope') return reply(200, { error: 'private-marker' });
  if (mode === 'bareEmpty') return reply(200, { earthquakes: [] });
  const count = mode === 'long' ? 50 : mode === 'emptyPage' ? 0 : 2;
  const earthquakes = Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    token: mode === 'long' ? String(i).padStart(3, '0').padEnd(120, 'a') : mode + '-' + i,
    fecha: i ? '2026-12-25T05:52:00.1234567Z' : '2026-12-26T05:55:00Z',
    magnitud: mode === 'below' || (mode !== 'long' && i === 0) ? 3.9 : 4,
    laltitud: '16.123456', longitud: '-99.987654',
    detalles: 'Simulado'.padEnd(100, 'X'), profundidad: '012.34'.padEnd(30, '0'),
    internal: 'private-marker',
  }));
  const pagination = {
    page: 1, limit: 50, total: count === 50 ? 51 : count, totalPages: count === 50 ? 2 : Number(count > 0),
    hasNext: count === 50, hasPrevious: false,
  };
  if (mode === 'maskedError') return reply(200, { error: 'private-marker', earthquakes: [],
    pagination: { ...pagination, total: 0, totalPages: 0 } });
  if (mode === 'wrongPage') pagination.page = 2;
  if (mode === 'wrongLimit') pagination.limit = 49;
  if (mode === 'wrongTotal') pagination.total = 3;
  if (mode === 'missingNext') delete pagination.hasNext;
  if (mode === 'wrongNext') pagination.hasNext = true;
  if (mode === 'missingRows') earthquakes.length = 0;
  if (mode === 'badDate') earthquakes[0].fecha = '2026-02-30T01:00:00Z';
  if (mode === 'badMagnitude') earthquakes[1].magnitud = null;
  if (mode === 'badCoords') earthquakes[0].longitud = '-99invalid';
  if (mode === 'duplicate') earthquakes[1].token = earthquakes[0].token;
  if (mode === 'missingId') Object.assign(earthquakes[1], { token: null, id: null });
  if (mode === 'fallback') earthquakes[1].token = null;
  if (mode === 'special') earthquakes[1].token = 'A&B<Z>';
  if (mode === 'wrongType') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end(JSON.stringify({ earthquakes, pagination }));
  }
  return reply(200, { earthquakes, pagination });
}

export function serveCatalog(req, res, url) {
  if (url.pathname === '/_fixture/catalog') {
    if (url.searchParams.has('mode')) mode = url.searchParams.get('mode');
    res.end(JSON.stringify({ reads, invalid }));
    return true;
  }
  if (!url.pathname.startsWith('/api/sismos/info/latest/')) return false;
  reads++;
  if (req.method !== 'GET' || req.url !== '/api/sismos/info/latest/50/1'
      || req.headers['x-apikey'] !== 'fixture-only' || req.headers.cookie || req.headers['if-none-match']) {
    invalid++;
  }
  catalog(res);
  return true;
}

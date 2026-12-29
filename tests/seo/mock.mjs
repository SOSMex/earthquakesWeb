import http from 'node:http';
const rows = ['a', 'b'].map((token, i) => ({
  token,
  magnitud: 4,
  laltitud: '16.4',
  longitud: '-99.7',
  detalles: '10 km al SUR de Simulado, GRO',
  fecha: '2026-12-26T05:5' + i + ':00Z',
}));
let mode = 'healthy';
const reads = [];
const dataKey = process.env.TEST_DATA_KEY ?? 'fixture-only';
http
  .createServer((req, res) => {
    const u = new URL(req.url, 'http://localhost');
    if (process.env.TEST_DATA_KEY && u.pathname === '/__test/control') {
      mode = u.searchParams.get('mode') || 'healthy';
      return res.end(JSON.stringify(reads.splice(0)));
    }
    if (u.pathname === '/EarthquakeEvent/abc') {
      reads.push({ url: req.url, method: req.method, cookie: !!req.headers.cookie });
      if (req.headers['x-api-key'] !== process.env.TEST_MONITOR_KEY)
        return res.writeHead(403).end();
      res.setHeader('Content-Type', 'application/json');
      return res.end(
        JSON.stringify({
          collapseKey: 'abc',
          location: 'Simulado',
          intensity: 'leve',
          dateUtc: rows[0].fecha,
          etas: {},
        }),
      );
    }
    if (u.pathname === '/__test/redirected') reads.push({ url: req.url });
    if (u.pathname.startsWith('/api/sismos/info/')) {
      if (req.headers['x-apikey'] !== dataKey) return res.writeHead(403).end();
      reads.push({ url: req.url, method: req.method, cookie: !!req.headers.cookie });
      res.setHeader('Content-Type', 'application/json');
      const fail = (status, message) =>
        res
          .writeHead(status, { 'Retry-After': mode === 'excess' ? '999999' : '7' })
          .end(JSON.stringify({ message }));
      if (mode === 'redirect') return res.writeHead(302, { Location: '/__test/redirected' }).end();
      if (mode === 'forbidden') return fail(403, 'gateway');
      if (mode === 'ambiguous') return fail(404, 'gateway');
      if (mode === 'down' || mode === 'excess') return fail(503, 'unavailable');
      if (mode === 'timeout') return setTimeout(() => fail(503, 'late'), 4000);
      if (mode === 'bad') return res.end('{');
      if (u.pathname.startsWith('/api/sismos/info/latest/')) {
        if (mode === 'empty') return fail(404, 'No earthquakes found');
        const limit = Number(u.pathname.split('/').at(-2));
        if (mode === 'zero')
          return res.end(
            JSON.stringify({
              earthquakes: [],
              pagination: {
                total: 0,
                totalPages: 0,
                limit,
                page: 1,
                hasPrevious: false,
                hasNext: false,
              },
            }),
          );
        if (mode === 'empty-ambiguous')
          return res.end(JSON.stringify({ earthquakes: [], pagination: {} }));
        const page = Number(u.pathname.split('/').pop());
        let earthquakes = rows;
        if (mode === 'echo') earthquakes = [{ ...rows[0], detalles: dataKey }];
        if (mode === 'duplicate') earthquakes = [rows[0], rows[0]];
        if (mode === 'incomplete')
          return res.end(
            JSON.stringify({
              earthquakes: rows,
              pagination: { page: 1, totalPages: 1, total: 4, hasNext: false, limit },
            }),
          );
        if (mode === 'mixed') earthquakes = [{ ...rows[0], fecha: 'bad' }, rows[1]];
        if (mode === 'pages') earthquakes = [rows[page - 1]];
        if (mode === 'long') earthquakes = [{ ...rows[0], detalles: 'z'.repeat(24000) }, rows[1]];
        return res.end(
          JSON.stringify({
            earthquakes,
            pagination: {
              page: mode === 'wrong-page' ? 42 : page,
              totalPages: mode === 'pages' ? 2 : 1,
              hasNext: mode === 'pages' && page === 1,
            },
          }),
        );
      }
      if (u.pathname.startsWith('/api/sismos/info/detail/')) {
        const row = rows.find((q) => q.token === u.pathname.split('/').pop());
        if (!row || mode === 'fallback' || mode === 'mixed')
          return fail(404, 'Earthquake not found');
        return res.end(JSON.stringify(row));
      }
    }
    let data = null;
    if (u.pathname.endsWith('/latest')) data = rows;
    if (u.pathname.endsWith('/detail'))
      data = rows.find((q) => q.token === u.searchParams.get('id')) ?? null;
    if (u.pathname.endsWith('/statistics')) {
      const start = u.searchParams.get('startDate');
      const end = u.searchParams.get('endDate');
      const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Mexico_City',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
      const expected = new Date(today + 'T12:00:00Z');
      expected.setUTCDate(expected.getUTCDate() - 30);
      if (end === today && start === expected.toISOString().slice(0, 10)) data = { totalCount: 2 };
      else res.statusCode = 400;
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ data, pagination: { current: 1, total: 1 } }));
  })
  .listen(46223, '127.0.0.1');

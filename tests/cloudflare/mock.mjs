import http from 'node:http';

let revision = 1;
const event = {
  collapseKey: 'sample', eventType: 'drill', intensity: 'moderado',
  location: 'Simulado', dateUtc: '2026-05-02T19:00:00Z', etas: {},
};
http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const quake = {
    token: 'muestra-' + revision, magnitud: 4.8, laltitud: '16.4', longitud: '-99.7',
    detalles: '10 km al SUR de Simulado, GRO', fecha: event.dateUtc,
  };
  const reply = data => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(data));
  };
  if (req.method === 'POST' && pathname === '/advance') return reply(++revision);
  if (pathname === '/revision') return reply(revision);
  if (pathname === '/api/earthquakes/latest') return reply({ data: [quake], pagination: { current: 1, total: 1 } });
  if (pathname === '/api/earthquakes/detail') return reply({ data: quake });
  if (pathname === '/api/earthquakes/event') return reply({ data: event });
  if (pathname === '/EarthquakeEvent/sample') return reply(event);
  if (pathname.includes('/statistics')) return reply({ data: { totalCount: 1 } });
  if (pathname.includes('/report')) return reply({ data: null });
  if (pathname.startsWith('/api/sismos/info/latest/')) return reply({ earthquakes: [quake], pagination: { page: 1, totalPages: 1 } });
  if (pathname.startsWith('/api/sismos/info/detail/')) return reply(pathname.endsWith('/missing') ? null : quake);
  res.writeHead(404);
  res.end();
}).listen(46123, '127.0.0.1', () => console.log('Mock ready'));

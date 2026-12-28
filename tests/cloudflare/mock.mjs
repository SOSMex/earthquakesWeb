import http from 'node:http';

import { mapImage } from './map-image.mjs';

const maps = { 240: await mapImage(240), 400: await mapImage(400) };
const metrics = { latest: {}, maps: [] };
let provider = 'ok';
let revision = 1;
const event = {
  collapseKey: 'sample', eventType: 'drill', intensity: 'moderado',
  location: 'Simulado', epicenterLat: 16.4, epicenterLng: -99.7, dateUtc: '2026-05-02T19:00:00Z', etas: {},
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
  if (pathname === '/metrics') return reply(metrics);
  if (req.method === 'POST' && ['/provider/ok', '/provider/error'].includes(pathname)) {
    provider = pathname.split('/').pop();
    return reply(provider);
  }
  const map = pathname.match(/^\/map\/(240|400)$/);
  if (map) {
    metrics.maps.push([provider, Number(map[1])]);
    if (provider === 'error') return res.writeHead(503).end();
    return res.writeHead(200, { 'Content-Type': 'image/png' }).end(maps[map[1]]);
  }
  if (req.method === 'POST' && pathname === '/advance') return reply(++revision);
  if (pathname === '/revision') return reply(revision);
  if (pathname === '/api/earthquakes/latest') return reply({ data: [quake], pagination: { current: 1, total: 1 } });
  if (pathname === '/api/earthquakes/detail') return reply({ data: quake });
  if (pathname === '/api/earthquakes/event') return reply({ data: event });
  if (pathname === '/EarthquakeEvent/sample') return reply(event);
  if (pathname.includes('/statistics')) return reply({ data: { totalCount: 1 } });
  if (pathname.includes('/report')) return reply({ data: null });
  if (pathname.startsWith('/api/sismos/info/latest/')) {
    metrics.latest[pathname] = (metrics.latest[pathname] ?? 0) + 1;
    return reply({ earthquakes: [quake], pagination: { page: 1, totalPages: 1 } });
  }
  if (pathname.startsWith('/api/sismos/info/detail/')) return reply(pathname.endsWith('/missing') ? null : quake);
  res.writeHead(404);
  res.end();
}).listen(46123, '127.0.0.1', () => console.log('Mock ready'));

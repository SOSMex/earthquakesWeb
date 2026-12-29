// Independent module for the existing preview only. No application bindings.
const feed = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson';
const official = 'https://sismosmx.app';
const zone = 'America/Mexico_City';
const dates = new Intl.DateTimeFormat('sv-SE', {
  timeZone: zone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const local = (t) => dates.format(t);
const day = (t) => local(t).slice(0, 10);
const iso = (t) => new Date(t).toISOString();
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
const color = (m) => (m >= 7 ? '#ef4444' : m >= 5 ? '#f97316' : m >= 3 ? '#eab308' : '#22c55e');
const idPattern = /^[a-z0-9_-]{3,40}$/;
const source = (q) => 'https://earthquake.usgs.gov/earthquakes/eventpage/' + q.id;
const validAge = (t, now) => Number.isSafeInteger(t) && t <= now + 60000 && now - t <= 30 * 60000;

function parseFeed({ metadata, features, type }, now) {
  if (!validAge(metadata?.generated, now)) throw Error('age');
  if (
    type !== 'FeatureCollection' ||
    metadata.status !== 200 ||
    !validAge(metadata.generated, now) ||
    !Array.isArray(features) ||
    features.length !== metadata.count
  )
    throw Error('feed');
  const rows = [],
    ids = new Set();
  for (const { id, properties: p, geometry: g } of features) {
    if (g.type !== 'Point' || !Array.isArray(g.coordinates) || typeof p.place !== 'string')
      throw Error('observation');
    const [lon, lat, depth] = g.coordinates;
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) throw Error('coordinates');
    if (lon < -120 || lon > -85 || lat < 12 || lat > 34 || !/, (?:Mexico|MX)$/i.test(p.place))
      continue;
    if (p.type !== 'earthquake') continue;
    if (
      typeof id !== 'string' ||
      !idPattern.test(id) ||
      ids.has(id) ||
      !Number.isFinite(depth) ||
      !Number.isFinite(p.mag) ||
      p.mag < 2.5 ||
      p.mag > 10 ||
      !Number.isSafeInteger(p.time) ||
      p.time > metadata.generated ||
      p.time < metadata.generated - 8 * 86400000 ||
      p.place.length > 180
    )
      throw Error('row');
    ids.add(id);
    rows.push({ id, lat, lon, depth, mag: p.mag, time: p.time, place: p.place });
  }
  return { generated: metadata.generated, rows: rows.sort((a, b) => b.time - a.time) };
}

// Cache a sanitized public projection under one fixed key. Never cache a failure.
async function catalog(url, ctx, fetcher, now) {
  const cache = globalThis.caches?.default;
  const key = new Request(new URL('/_internal/usgs-week-v1', url.origin));
  const cached = await cache?.match(key).catch(() => undefined);
  if (cached) {
    const data = await cached.json();
    if (validAge(data.generated, now) && now >= data.read && now - data.read < 300000)
      return { ...data, hit: true };
  }
  const response = await fetcher(feed, {
    redirect: 'manual',
    signal: AbortSignal.timeout(6000),
    headers: { Accept: 'application/geo+json, application/json' },
  }).catch((error) => {
    const msg = String(error.message);
    const category = [
      'DNS',
      'timeout',
      'SSL',
      'TLS',
      'network',
      'internal',
      'blocked',
      'connection',
      'subrequest',
      'disconnected',
      'certificate',
      'forbidden',
      'fetch',
      'restricted',
      'unreachable',
    ].find((tag) => msg.toLowerCase().includes(tag.toLowerCase()));
    throw Error('read-' + (category || 'unknown'));
  });
  if (response.status !== 200) throw Error('HTTP-' + response.status);
  if (!response.headers.get('content-type')?.includes('json')) throw Error('mime');

  const json = await response.json().catch(() => {
    throw Error('json');
  });
  const data = { ...parseFeed(json, now), read: now };
  if (cache)
    ctx.waitUntil(
      cache
        .put(key, Response.json(data, { headers: { 'Cache-Control': 'public, max-age=300' } }))
        .catch(() => {}),
    );
  return { ...data, hit: false };
}

// Natural Earth 1:110m country boundaries (public domain), clipped to the region.
const [neighbors, mexico] = [
  'M961,-48 968,49 967,50 956,51 945,60 942,68 917,84 905,95 895,109 891,126 895,143 902,164 912,181 912,191 923,219 922,235 921,244 916,259 909,262 898,259 895,249 886,243 875,222 864,204 861,195 866,179 860,166 842,146 834,142 812,153 808,152 797,140 783,134 758,137 739,135 722,136 713,140 717,147 717,156 721,161 717,164 709,161 701,165 685,164 668,152 649,155 633,149 619,151 601,156 581,174 559,185 547,196 542,207 542,223 543,235 547,243 538,244 523,239 506,231 499,220 495,203 482,189 474,175 463,159 447,149 429,150 416,169 397,162 386,154 380,141 373,129 360,118 349,110 341,102 303,102 303,112 285,112 241,112 191,95 158,83 160,79 132,81 107,83 103,71 89,57 79,54 77,47 64,46 56,40 36,37 30,33 28,20 6,-4 -12,-37 -18,-48 -11,-43ZM957,219 968,227 948,230 946,221 946,221 968,220ZM968,283 967,281 959,274 964,259 968,260 964,259ZM968,643 967,648 967,642 862,648 860,646 859,637 868,634 875,648 876,643 885,648 887,648 886,647 908,648 913,645 926,640 933,633 946,635 945,637 957,638ZM844,601 849,615 858,624 868,634 868,634 859,637 862,648 860,646 844,648 844,647 838,641 829,636 822,633 820,626 815,622 816,629 812,635 807,628 799,626 796,621 797,613 799,606 793,603 798,598 802,595 816,601 821,598 828,600 832,605 838,607ZM844,585 839,591 840,598 844,601 844,601 838,607 832,605 828,600 821,598 816,601 802,595 798,598 791,590 780,581 776,573 766,565 755,554 758,550 761,554 763,552 770,551 773,546 776,546 775,534 781,533 785,533 790,527 796,532 799,529 803,526 810,519 811,515 813,515 816,509 818,508 822,512 826,513 831,510 837,510 844,507 847,504 855,504 853,506 852,512 854,521 849,529 847,538 846,549 847,555 848,566 844,568 842,579ZM835,488 841,494 849,497 855,504 855,504 847,504 844,507 837,510 831,510 826,513 822,512 818,508 816,509 813,515 811,515 810,519 803,526 799,529 796,532 790,527 785,533 781,533 775,534 776,546 773,546 770,551 763,552 759,545 753,543 754,533 751,531 747,529 737,532 736,528 729,525 725,520 718,518 723,512 721,507 723,502 733,496 743,487 745,487 750,483 756,483 758,485 762,484 772,486 782,485 789,483 792,480 799,481 804,483 810,482 814,480 824,483 828,484ZM710,525 714,522 713,519 718,518 718,518 725,520 729,525 736,528 737,532 747,529 751,531 754,533 753,543 750,548 737,548 729,546 720,541 708,540 702,534 703,531ZM691,530 677,530 667,525 655,515 655,515 656,508 658,502 655,498 666,478 694,478 694,470 691,469 688,464 680,458 672,450 682,450 682,436 703,436 723,437 723,456 721,483 728,483 735,487 737,483 743,487 733,496 723,502 721,507 723,512 718,518 713,519 714,522 710,525 703,531 702,534ZM728,483 721,483 723,456 723,437 723,437 723,433 725,432 729,435 737,420 741,420 741,424 746,424 745,430 742,441 744,444 741,453 743,455 740,467 736,474 732,474ZM968,420 963,421 968,432 961,427ZM841,317 852,312 869,310 874,307 874,307 893,309 910,309 931,318 940,326 968,329 960,324 968,367 965,366 957,359 952,346 940,347 919,340 913,335 884,331 876,327 885,321 863,319 847,332 838,332 835,338 824,341 815,338 826,331 831,322Z',
  'M134,140 126,124 116,105 107,83 107,83 132,81 160,79 158,83 191,95 241,112 285,112 303,112 303,102 341,102 349,110 360,118 373,129 380,141 386,154 397,162 416,169 429,150 447,149 463,159 474,175 482,189 495,203 499,220 506,231 523,239 538,244 547,243 538,264 535,281 533,314 531,325 535,338 541,350 546,369 560,387 566,400 574,412 598,418 607,429 626,422 643,419 659,415 673,411 687,401 692,387 694,367 698,360 713,354 736,348 756,349 769,347 774,352 773,364 762,378 756,392 760,397 757,407 752,426 746,420 741,420 737,420 729,435 725,432 723,433 723,437 703,436 682,436 682,450 672,450 680,458 688,464 691,469 694,470 694,478 666,478 655,498 658,502 656,508 655,515 630,489 619,481 601,475 588,477 571,486 560,488 544,482 528,477 507,466 491,463 466,452 447,440 442,434 429,433 407,425 398,414 374,400 363,385 358,374 365,371 363,364 368,358 368,350 361,339 359,330 351,317 332,294 310,275 299,260 280,250 276,244 280,229 268,224 255,212 250,195 238,193 225,181 215,169 214,162 202,143 194,125 195,116 179,106 171,107 159,101 155,111 159,122 161,140 169,150 185,167 189,172 192,174 195,182 199,182 203,197 210,203 215,212 228,224 236,246 242,257 248,268 250,281 260,282 269,293 277,303 276,308 267,316 263,316 258,302 243,288 227,276 216,270 217,253 213,240 203,232 188,222 185,225 179,218 166,213 153,199 154,197 163,198 172,189 172,178 155,161 143,155Z',
];
const point = (x, y) => `${((x + 122) * 22).toFixed(2)} ${((36 - y) * 24).toFixed(2)}`;
function map(rows) {
  const cities = [
    [-117, 32, 'Tijuana'],
    [-106.1, 28.6, 'Chihuahua'],
    [-100.3, 25.7, 'Monterrey'],
    [-103.3, 20.7, 'Guadalajara'],
    [-99.1, 19.4, 'CDMX'],
    [-89.6, 20.97, 'Mérida'],
    [-96.7, 17.1, 'Oaxaca'],
  ];
  return `<svg id="geo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 600" aria-label="Mapa de epicentros. Selecciona un punto o usa el listado." role="group" tabindex="0">
 <rect x="-150" y="-150" width="1200" height="900" fill="#0a2131"/>
 <path d="${neighbors}" fill="#1a3442" stroke="#506572"/>
 <path d="${mexico}" fill="#28495b" stroke="#85a4b0" stroke-width="1.4"/>
 <g fill="#c1d7dd" font-size="16">${cities.map(([x, y, n]) => `<text transform="translate(${point(x, y)})" text-anchor="middle">${n}</text>`).join('')}</g>
 <text fill="#7395ab" x="115" y="492" font-size="17" font-style="italic">Océano Pacífico</text>
 ${rows
   .slice()
   .reverse()
   .map(
     (q) =>
       `<a href="/sismos/${q.id}" aria-label="M${q.mag} ${esc(q.place)}"><g transform="translate(${point(q.lon, q.lat)})" fill="${color(q.mag)}"><title>M${q.mag} · ${esc(q.place)}</title><circle r="25" opacity=".2"/><circle r="12" stroke="#fff" stroke-width="2"/></g></a>`,
   )
   .join('')}</svg>`;
}

function controls() {
  const svg = document.querySelector('#geo'),
    v = svg.viewBox.baseVal;
  let drag = null,
    moved = false;
  function set(x, y, w) {
    v.width = Math.max(55, Math.min(880, w));
    v.height = (v.width * 600) / 880;
    v.x = Math.max(0, Math.min(880 - v.width, x));
    v.y = Math.max(0, Math.min(600 - v.height, y));
    document.querySelector('#level').textContent = Math.round(880 / v.width) + '×';
  }
  function zoom(f) {
    const w = Math.max(55, Math.min(880, v.width * f));
    set(v.x + (v.width - w) / 2, v.y + (v.height - (w * 600) / 880) / 2, w);
  }
  document.querySelector('#plus').onclick = () => zoom(0.5);
  document.querySelector('#minus').onclick = () => zoom(2);
  document.querySelector('#home').onclick = () => set(0, 0, 880);
  svg.onkeydown = (e) => {
    const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[
      e.key
    ];
    if (d) {
      e.preventDefault();
      set(v.x + (d[0] * v.width) / 6, v.y + (d[1] * v.height) / 6, v.width);
    }
    if (e.key === '+') zoom(0.5);
    if (e.key === '-') zoom(2);
  };
  svg.onpointerdown = (e) => {
    moved = false;
    drag = [e.clientX, e.clientY, v.x, v.y];
  };
  svg.onpointermove = (e) => {
    if (!drag || v.width === 880) return;
    const x = e.clientX - drag[0],
      y = e.clientY - drag[1];
    if (Math.hypot(x, y) < 5) return;
    moved = true;
    svg.setPointerCapture(e.pointerId);
    set(
      drag[2] - (x * v.width) / svg.clientWidth,
      drag[3] - (y * v.width) / svg.clientWidth,
      v.width,
    );
  };
  svg.onpointerup = svg.onpointercancel = () => {
    drag = null;
  };
  svg.addEventListener(
    'click',
    (e) => {
      if (moved && e.detail) e.preventDefault();
      moved = false;
    },
    true,
  );
}

const style = `*{box-sizing:border-box}body{margin:0;background:#09141f;color:#f2f6f9;font:16px/1.5 system-ui,sans-serif}a{color:inherit;text-decoration:none}a:focus-visible,button:focus-visible,svg:focus-visible{outline:3px solid #ffcc64;outline-offset:2px}svg a:focus circle{stroke:#fff;stroke-width:5}aside{text-align:center;padding:8px;background:#fdd78a;color:#302209;font-size:14px;font-weight:700}header,main,footer{width:min(1150px,93%);margin:auto}header,nav,.toolbar,.row,.bar{display:flex;align-items:center;gap:18px}header{justify-content:space-between;padding:18px 0;border-bottom:1px solid #233544}header b{letter-spacing:-1px;font-size:22px}b span,nav a:hover,nav a[aria-current],footer a,.link,.eyebrow{color:#62e7ce}nav{font-weight:600;font-size:15px}h1{font-size:clamp(27px,4vw,45px);line-height:1.12;letter-spacing:-.035em;margin:8px 0 12px}p{color:#b6cbd5;margin:6px 0}main{padding:30px 0}.eyebrow,small{font-size:13px}.eyebrow{font-weight:750;letter-spacing:.09em}.grid{display:grid;grid-template-columns:1.5fr 1fr;gap:22px;margin-top:24px;align-items:start}figure,article{margin:0;border:1px solid #294354;border-radius:18px;overflow:hidden;background:#102230}#geo{width:100%;display:block;touch-action:none;cursor:grab}#geo a{cursor:pointer}.toolbar,.bar{justify-content:space-between;padding:10px 15px;gap:8px}.bar{border-bottom:1px solid #294354;padding:17px}.toolbar small{color:#acc3cd}button{background:#203d50;border:0;color:white;border-radius:10px;height:42px;min-width:42px;font-size:17px;cursor:pointer}.row{gap:14px;padding:17px;border-bottom:1px solid #233b4c}.row:hover,button:hover{background:#244151}.row:last-child{border:0}.row b{font-size:15px;display:block}.row small{color:#b0c8d5}.mag{border-left:4px solid;padding-left:8px;white-space:nowrap;font-weight:bold}.mag[data-color="#eab308"]{border-color:#eab308}.mag[data-color="#22c55e"]{border-color:#22c55e}.mag[data-color="#f97316"]{border-color:#f97316}.mag[data-color="#ef4444"]{border-color:#ef4444}.arrow{margin-left:auto}.detail{padding:20px}.detail b{font-size:24px}.detail p{margin:10px 0}.link,footer a{text-decoration:underline}footer{padding:20px 0 50px;font-size:14px;border-top:1px solid #294354}footer p{max-width:90ch} @media(max-width:780px){.grid{grid-template-columns:1fr;gap:16px;margin-top:17px}header{flex-wrap:wrap;gap:6px;padding:12px 0}nav{font-size:14px;gap:12px}main{padding:18px 0}p{font-size:14px}.toolbar{padding:7px 10px}aside{font-size:13px}.toolbar small{font-size:12px}}`;

function page(path, title, content, nonce, q, rows = []) {
  const canonical = q ? source(q) : official + path;
  const description =
    'Sismos de México identificados por USGS en los últimos 7 días, M2.5 o mayor. Horarios de la Ciudad de México.';
  const schema = q
    ? {
        '@type': 'WebPage',
        name: title,
        temporalCoverage: iso(q.time),
        spatialCoverage: {
          '@type': 'Place',
          geo: { '@type': 'GeoCoordinates', latitude: q.lat, longitude: q.lon },
        },
      }
    : {
        '@type': 'ItemList',
        itemListElement: rows.map((a, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          url: source(a),
        })),
      };
  return `<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} | Sismos MX · Preview</title>
 <meta name="robots" content="noindex,nofollow"><link rel="canonical" href="${canonical}"><meta name="description" content="${description}"><meta property="og:title" content="${esc(title)}"><meta property="og:type" content="website"><meta property="og:description" content="${description}"><meta property="og:url" content="${canonical}"><meta property="og:image" content="https://sismosmx.app/og-image.png">
 <style nonce="${nonce}">${style}</style><script type="application/ld+json" nonce="${nonce}">${JSON.stringify({ '@context': 'https://schema.org', ...schema }).replaceAll('<', '\\u003c')}</script></head>
 <body><aside>Vista previa de Cloudflare · No usar como alerta sísmica</aside><header><a href="/"><b>Sismos <span>MX</span></b></a><nav aria-label="Principal">${[
   ['/', 'Inicio'],
   ['/sismos', 'Catálogo'],
   ['/sismos/hoy', 'Hoy'],
 ]
   .map(([p, label]) => `<a href="${p}"${path === p ? ' aria-current="page"' : ''}>${label}</a>`)
   .join('')}</nav></header>
 <main><div class="eyebrow">USGS · MÉXICO · M2.5+</div><h1>${esc(title)}</h1>${content}</main>
 <footer><p>Fuente · <a href="${feed}">USGS, resumen semanal</a>. Solo eventos identificados con México por el proveedor. La cobertura difiere del catálogo del SSN y puede tener retrasos. Horarios de CDMX.</p>
 <p>Cartografía generalizada · Natural Earth. <a href="/api/earthquakes/latest">Ver datos JSON</a>${q ? ` · <a href="/api/earthquakes/detail?id=${q.id}">JSON de ficha</a>` : ''} · <a href="/sitemap.xml">Sitemap XML</a></p></footer></body></html>`;
}
function body(data, rows, q, nonce, duration) {
  const info = `<p>Reporte del USGS · ${local(data.generated)} CDMX · Últimos 7 días</p><small>Lectura de catálogo · ${data.hit ? 'Caché local' : 'USGS'} · ${duration} ms</small>`;
  if (!rows.length)
    return (
      info +
      '<p>No hay sismos en esta selección del USGS. Consulta el catálogo semanal para ver otros registros.</p><a class="link" href="/sismos">Ver catálogo</a>'
    );
  const panel = q
    ? `<div class="detail"><b>M${q.mag}</b><p>${local(q.time)} CDMX</p><p>Profundidad · ${q.depth} km</p><p>Latitud · ${q.lat}<br>Longitud · ${q.lon}</p><p><a class="link" href="${source(q)}">Ficha original del USGS ↗</a></p><a class="link" href="/sismos">Volver al catálogo</a></div>`
    : `<div class="bar"><strong>Epicentros</strong><small>${rows.length} ${rows.length === 1 ? 'registro' : 'registros'}</small></div>${rows.map((a) => `<a class="row" href="/sismos/${a.id}"><span class="mag" data-color="${color(a.mag)}">M${a.mag}</span><span><b>${esc(a.place)}</b><small>${local(a.time)} · ${a.depth} km prof.</small></span><span class="arrow" aria-hidden="true">›</span></a>`).join('')}`;
  return (
    info +
    `<div class="grid"><figure>${map(rows)}<figcaption class="toolbar"><small>Natural Earth · <span id="level">1×</span></small><div><button id="minus" aria-label="Alejar">−</button> <button id="plus" aria-label="Acercar">+</button> <button id="home">Centrar</button></div></figcaption></figure><article>${panel}</article></div><script nonce="${nonce}">(${controls.toString()})()</script>`
  );
}
async function handle(req, ctx, fetcher = fetch, now = Date.now()) {
  const url = new URL(req.url),
    path = url.pathname;
  const nonce = crypto.randomUUID().replaceAll('-', '');
  const headers = {
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
  };
  const reply = (status, content, type = 'text/plain', extra = {}) =>
    new Response(req.method === 'HEAD' ? null : content, {
      status,
      headers: { ...headers, ...extra, 'Content-Type': type + '; charset=utf-8' },
    });
  if (!['GET', 'HEAD'].includes(req.method))
    return reply(405, 'Solo lectura', 'text/plain', { Allow: 'GET, HEAD' });
  if (path === '/robots.txt') return reply(200, 'User-agent: *\nDisallow: /\n');
  const names = {
    '/': 'Últimos sismos en México',
    '/sismos': 'Catálogo de sismos',
    '/sismos/hoy': 'Sismos de hoy en México',
  };
  const detail = Object.hasOwn(names, path) ? null : path.match(/^\/sismos\/([a-z0-9_-]{3,40})$/);
  const latest = path === '/api/earthquakes/latest',
    single = path === '/api/earthquakes/detail',
    api = single || latest;
  const id = single ? url.searchParams.get('id') : detail?.[1];
  const xml = path === '/sitemap.xml';
  if (!api && !detail && !xml && !Object.hasOwn(names, path))
    return reply(404, 'Vista previa · Ruta no disponible');
  if (single && (!id || !idPattern.test(id)))
    return reply(400, '{"error":"id"}', 'application/json');
  let data;
  try {
    data = await catalog(url, ctx, fetcher, now);
  } catch (error) {
    const reason =
      /^(age|feed|read-[a-zA-Z]+|json|coordinates|row|observation|mime|HTTP-\d{3})$/.test(
        error.message,
      )
        ? error.message
        : error.name === 'TimeoutError'
          ? 'timeout'
          : error.name === 'TypeError'
            ? 'type'
            : 'runtime';
    const msg = 'Catálogo temporalmente no disponible';
    return reply(
      503,
      api
        ? JSON.stringify({ error: msg })
        : xml
          ? msg
          : page(
              path,
              msg,
              `<p>No pudimos verificar la fuente. Intenta de nuevo en unos minutos.</p><small>USGS · ${reason}</small> <a class="link" href="">Reintentar</a>`,
              nonce,
            ),
      api ? 'application/json' : xml ? 'text/plain' : 'text/html',
      { 'Retry-After': '60' },
    );
  }
  const duration = Math.max(0, Date.now() - now);
  headers['Server-Timing'] = `catalog;dur=${duration};desc="${data.hit ? 'cache' : 'usgs'}"`;
  headers['X-Source-Generated'] = iso(data.generated);
  const q = id && data.rows.find((a) => a.id === id);
  if (id && !q)
    return reply(
      404,
      api
        ? '{"error":"outside-week"}'
        : page(
            path,
            'Registro fuera del catálogo semanal',
            '<a class="link" href="/sismos">Ver catálogo</a>',
            nonce,
          ),
      api ? 'application/json' : 'text/html',
    );
  if (api)
    return reply(
      200,
      JSON.stringify({ source: 'USGS', generated: iso(data.generated), data: q || data.rows }),
      'application/json',
    );
  if (xml) {
    const urls = Object.keys(names).map((p) => '<url><loc>' + url.origin + p + '</loc></url>');
    for (const a of data.rows)
      if (a.mag >= 4)
        urls.push(
          `<url><loc>${url.origin}/sismos/${a.id}</loc><lastmod>${iso(a.time)}</lastmod></url>`,
        );
    return reply(
      200,
      `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`,
      'application/xml',
    );
  }
  const rows = q
    ? [q]
    : path === '/sismos/hoy'
      ? data.rows.filter((a) => day(a.time) === day(now))
      : data.rows;
  return reply(
    200,
    page(
      path,
      q ? `Sismo M${q.mag} · ${q.place}` : names[path],
      body(data, rows, q, nonce, duration),
      nonce,
      q,
      rows,
    ),
    'text/html',
  );
}
export default {
  fetch(req, env, ctx) {
    return handle(req, ctx);
  },
};

import assert from 'node:assert/strict';
const read = async path => {
  const r = await fetch('http://127.0.0.1:46224'+path,{redirect:'error',signal:AbortSignal.timeout(10000)});
  assert.equal(r.status,200);
  return r.text();
};
for(const [i,id] of ['a','b'].entries()) {
  const html=await read('/sismos/'+id);
  assert.equal(html.match(/<title>(.*?)<\/title>/)?.[1],'Sismo M4.0 Simulado, GRO · 25/12/2026 23:5'+i+' | Sismos MX');
  const url='https://sismosmx.app/sismos/'+id;
  assert(html.includes('rel="canonical" href="'+url+'"'));
  const schema=Array.from(html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g),m=>JSON.parse(m[1]));
  assert(schema.some(x=>x['@type']==='BreadcrumbList'));
  assert(schema.some(x=>x['@type']==='WebPage' && x.url===url &&
    x.temporalCoverage?.startsWith('2026-12-26T05:5'+i) && x.spatialCoverage.geo.latitude===16.4));
  assert.doesNotMatch(html,/EventScheduled|fixture-only/);
}
const today=new Intl.DateTimeFormat('es-MX',{timeZone:'America/Mexico_City',day:'numeric',month:'short',year:'numeric'}).format(new Date());
const statistics = await read('/sismos/estadisticas');
assert(statistics.includes('00:00 — '+today+' 00:00 (CDMX)'));
assert(statistics.includes('Total de sismos'));
assert(!statistics.includes('No se pudieron cargar las estadísticas'));
assert((await read('/')).includes('CollectionPage'));
console.log('PASS SSR titles, canonicals, JSON-LD, statistics and home');

const assert = require('node:assert/strict');
const { quakeTitle, quakePageData, statisticsPeriod } = require('../../.tmp/seo/lib/quake-metadata.js');
const q = {magnitude:4,town:'Simulado',state:'GRO',isoDate:'2027-01-01T05:59:00Z',lat:16,lng:-99};
assert( quakeTitle(q).includes('31/12/2026 23:59') );
assert( quakeTitle({...q,isoDate:'2027-01-01T06:00:00Z'}).includes('01/01/2027 00:00') );
assert( quakeTitle({...q,town:'a'.repeat(100)}).length<=48 );
const period=statisticsPeriod(new Date(q.isoDate));
assert.equal(period.end,'2026-12-31');
assert.equal(period.start,'2026-12-01');
const localDate = new Intl.DateTimeFormat('es-MX', {
  timeZone:'America/Mexico_City',day:'numeric',month:'short',year:'numeric',
});
const expectedLabel = (start,end) => [start,end].map(key =>
  localDate.format(new Date(key+'T12:00:00Z'))+' 00:00').join(' — ')+' (CDMX)';
assert.equal(period.label,expectedLabel('2026-12-01','2026-12-31'));
const january = statisticsPeriod(new Date('2027-01-01T06:00:00Z'));
assert.equal(january.label,expectedLabel('2026-12-02','2027-01-01'));
assert.equal(statisticsPeriod(new Date('2028-03-01T06:00:00Z')).start,'2028-01-31');
assert.equal(january.end,'2027-01-01');
const schema=quakePageData(q,'https://example.invalid/sismos/a');
assert.equal(schema.temporalCoverage,q.isoDate);
assert.equal(schema.citation,'https://www.ssn.unam.mx/');
assert.doesNotMatch(JSON.stringify(schema),/EventScheduled|organizer|AttendanceMode|offers/);
console.log('PASS metadata and CDMX rollover',process.env.TZ);

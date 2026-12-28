import type { EarthquakeProps } from '../components/widgets/earthquakes-table/model';
import { formatDateInMexicoCity, mexicoCityDateKey } from '../utils/dateTime.utility';

function place(q: EarthquakeProps) {
  return [q.town?.trim(), String(q.state || '').trim()].filter(Boolean).join(', ') || 'México';
}

/** Keep the minute even when the location needs shortening for the layout suffix. */
export function quakeTitle(q: EarthquakeProps): string {
  const when = new Date(q.isoDate);
  const [year, month, day] = mexicoCityDateKey(when).split('-');
  const clock = formatDateInMexicoCity(when, {
    hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
  });
  const suffix = ` · ${day}/${month}/${year} ${clock}`;
  const prefix = `Sismo M${q.magnitude.toFixed(1)} `;
  const location = [place(q), String(q.state || '').trim(), 'México']
    .find((name) => name && prefix.length + name.length + suffix.length <= 48);
  return `${prefix}${location || 'México'}${suffix}`;
}

/** The coverage time is the observed earthquake, independent of publication time. */
export function quakePageData(q: EarthquakeProps, url: string) {
  const canonical = new URL(url);
  const id = canonical.pathname.split('/').pop();
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: quakeTitle(q),
    url,
    inLanguage: 'es-MX',
    description: q.details || `Sismo de magnitud ${q.magnitude} en ${place(q)}`,
    temporalCoverage: q.isoDate,
    spatialCoverage: {
      '@type': 'Place',
      name: place(q),
      geo: { '@type': 'GeoCoordinates', latitude: q.lat, longitude: q.lng },
    },
    citation: 'https://www.ssn.unam.mx/',
    image: `${canonical.origin}/api/og/earthquake/${id}`,
  };
}

export function statisticsPeriod(now = new Date()) {
  const end = mexicoCityDateKey(now);
  const startDay = new Date(`${end}T12:00:00Z`);
  startDay.setUTCDate(startDay.getUTCDate() - 30);
  // The API includes the end date at midnight, not the rest of that day.
  const first = formatDateInMexicoCity(startDay, { day: 'numeric', month: 'short', year: 'numeric' });
  const last = formatDateInMexicoCity(now, { day: 'numeric', month: 'short', year: 'numeric' });
  return {
    start: mexicoCityDateKey(startDay),
    end,
    label: `${first} 00:00 — ${last} 00:00 (CDMX)`,
  };
}

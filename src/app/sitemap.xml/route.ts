import { MetadataRoute } from 'next';
import { getCanonicalSiteUrl } from '@/lib/seo';
import { readSitemapCatalog, type Observation } from './catalog';

export const dynamic = 'force-dynamic';

const ABOUT_LASTMOD = '2026-03-11T06:29:52.000Z';
const LEGAL_LASTMOD = '2023-12-13T04:36:28.000Z';
const ALERTA_LASTMOD = '2026-10-21T06:00:00.000Z';

function sitemap(earthquakes: Observation[]): MetadataRoute.Sitemap {
  const baseUrl = getCanonicalSiteUrl();
  const newestQuake = earthquakes
    .map((earthquake) => earthquake.isoDate)
    .sort()
    .at(-1);
  const quakeLastmod = newestQuake ? new Date(newestQuake) : new Date(ALERTA_LASTMOD);

  const pages: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified: quakeLastmod,
      changeFrequency: 'hourly',
      priority: 1,
    },
    {
      url: `${baseUrl}/sismos`,
      lastModified: quakeLastmod,
      changeFrequency: 'hourly',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/sismos/hoy`,
      lastModified: quakeLastmod,
      changeFrequency: 'hourly',
      priority: 0.95,
    },
    {
      url: `${baseUrl}/sismos/estadisticas`,
      lastModified: quakeLastmod,
      changeFrequency: 'daily',
      priority: 0.6,
    },
    {
      url: `${baseUrl}/alerta-sismica`,
      lastModified: new Date(ALERTA_LASTMOD),
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: `${baseUrl}/acerca-de`,
      lastModified: new Date(ABOUT_LASTMOD),
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}/legal`,
      lastModified: new Date(LEGAL_LASTMOD),
      changeFrequency: 'yearly',
      priority: 0.3,
    },
  ];

  earthquakes
    .filter((earthquake) => earthquake.magnitude >= 4)
    .forEach((earthquake) => {
      pages.push({
        url: `${baseUrl}/sismos/${earthquake.id}`,
        lastModified: new Date(earthquake.isoDate),
        changeFrequency: 'weekly',
        priority: 0.8,
      });
    });

  return pages;
}

function renderXml(pages: MetadataRoute.Sitemap) {
  const entries = pages.map((page) => {
    const loc = page.url.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const date = page.lastModified;
    return [
      '<url>',
      `<loc>${loc}</loc>`,
      `<lastmod>${date instanceof Date ? date.toISOString() : date}</lastmod>`,
      `<changefreq>${page.changeFrequency}</changefreq>`,
      `<priority>${page.priority}</priority>`,
      '</url>',
    ].join('\n');
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    '</urlset>',
    '',
  ].join('\n');
}

export async function GET() {
  const catalog = await readSitemapCatalog();
  if (!catalog.ok) {
    return new Response('Mapa del sitio temporalmente no disponible.', {
      status: 503,
      headers: {
        'Cache-Control': 'private, no-store',
        'Retry-After': catalog.retry,
        'Content-Type': 'text/plain; charset=utf-8',
      },
    });
  }
  return new Response(renderXml(sitemap(catalog.rows)), {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=0, s-maxage=60',
    },
  });
}

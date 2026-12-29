# Cloudflare read-only preview

This is a standalone Worker alongside the OpenNext experiment in RFC-002. It has one default fetch handler, no bindings, migrations, secrets, scheduled events, custom domain or application access. Use only on the designated demo Worker. Roll back by restoring the previously recorded demo version. Do not route the website here.

## Behavior and differences

| Surface | Existing site | Read-only Worker |
| --- | --- | --- |
| Home, catalog, Today, detail | Next SSR/ISR, first-party IDs, Mexico City dates | Server HTML for /, /sismos, /sismos/hoy, /sismos/:id with USGS IDs, no hydration requirement |
| Catalog and detail | API_URL and SELF_SECRET guard Next routes. DATA_API_URL and DATA_API_KEY authorize the .NET origin | GET /api/earthquakes/latest and /api/earthquakes/detail?id=… return a USGS projection. No keys, cookie forwarding, pagination or compatibility claim |
| Statistics, report locations and comments | .NET service, private inputs possible | Excluded |
| Event, invitations, Circle, app links and promo | Monitor Alerts, app/service credentials and cookies | Excluded. No app association files, store redirects, redemption, push or writes |
| Map | NEXT_PUBLIC_GOOGLE_MAPS_API_KEY, Google JS SDK and dark style | Inline SVG with [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) public domain boundaries and original magnitude colors. No tiles or tracking. Approximate geography only |
| SEO and sharing | Canonicals, JSON-LD, /api/og/earthquake/:token and /api/og/event/:id use Mapbox when authorized | Lists canonicalize to the primary site, USGS detail canonicalizes to its source. Generic existing OG image, preview-local sitemap with M4+ details, robots disallow and noindex |
| Traffic | IndexNow, analytics and private requests in application paths | No IndexNow, analytics, browser requests to external data providers or CORS grants. Fixed HTTPS read, no redirects, private no-store responses, restrictive CSP and no referrer |

The public [USGS weekly M2.5+ feed](https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson) uses provider attribution by place suffix (Mexico or MX) and regional coordinates. This selection can omit offshore events. The report time is not the event time. A detail can leave the rolling window. This is unsuitable for alerts.

One public GET per cache miss. Cache API stores a sanitized projection per location for up to five minutes. Concurrent misses may read independently. Reject reports older than 30 minutes and fail closed on errors or six-second timeouts. There is no global consistency or stale fallback. A complete upstream data outage returns 503 with Retry-After. A confirmed empty selection stays 200. No R2 or durable storage.

## Validation

Use Node 20+ and run `node --check preview/read-only.mjs` and `node --test tests/public-workers/contract.mjs`. Tests replace fetch, clock and cache only in the test process. Review the banner, source date, map zoom, arrow keys, marker and list navigation, day filter, JSON and XML on desktop and mobile. Server-Timing describes catalog retrieval only. Use a cold read followed by a warm detail. Never use a load test against public origins.

## Release gates

Retain Vercel and the existing Next implementation. Full parity needs a separate scoped read service, ingestion timestamps, validated year boundary and negative caching, capacity checks, provider permissions, CDN and crawler validation, and a separate rollout decision. This module does not depend on proposed backend flags or change the protected application routes.

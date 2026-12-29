# Original Next app on local Workers

Use a clean Linux checkout with Node 24, npm, curl, setsid and Chromium. Run
`npm ci --ignore-scripts --no-audit --no-fund` and then
`CHROMIUM_PATH=/path/to/chromium npm run test:cloudflare`. Reserve loopback ports
46223–46226. Never upload this configuration, the test build or its state.

## What changes on Workers

The adapter uses the original route tree, page components, public IDs, metadata
and .NET endpoints. Only the Workers build sets `SISMOS_WORKER_BUILD=1`. Next's
`connection()` makes catalog routes dynamic in that build. Verify the prerender
manifest excludes the catalog and sitemap. The normal Vercel build keeps its
existing ISR, API authentication and provider configuration.

The preview entry point is `worker/index.mjs`. It validates required reads before
rendering and shares promises with Next via request-scoped AsyncLocalStorage.
The origin key goes only in an HTTPS header (loopback HTTP for local tests).
No cookies or caller headers are forwarded. No self-call, R2 bucket, queue,
shared response cache or last-good snapshot is required. Explicit absence still
checks the existing latest-list fallback. Optional community reports retain their
graceful degradation. Recheck the preflight limits whenever page sizes change.

Only the isolated Worker uses a header (`X-Sismos-Key`) for optional authenticated
operator reads of /api/earthquakes. With SELF_SECRET absent these routes deny
access. Do not put a key in a URL. The preview denies promo, invitations and
analytics paths and applies noindex and private, no-store to dynamic responses.
The local browser blocks all external traffic. This intentionally leaves real
maps and provider credentials outside the test.

## Validation and release boundaries

- The test builds with no application secrets. It creates random markers for
  loopback runtime headers, scans build, bundle, state and logs, checks URLs,
  cookies and responses, and removes the temporary marker file on exit.
- The suite compares Node and workerd SSR, text, links, metadata, JSON-LD,
  redirects, well-known files, OG fallback and two viewport captures. It also
  exercises pagination actions, failures, recovery, strict negative responses,
  long rows, cookies and concurrent detail reads. Screenshots stay in .tmp.
- No hosted configuration is included. Require approval for an isolated Access
  policy, ASSETS and IMAGES capacity, DATA_API_URL and a scoped read-only
  DATA_API_KEY runtime secret. Event coverage requires MONITOR_ALERTS_URL and
  MONITOR_ALERTS_API_KEY. Optional protected operator checks need a new
  preview-only SELF_SECRET. Use a restricted public Maps browser key at build
  time. Never import a production environment or expose service keys at build.
- Keep the original canonical and store destinations. Do not set API_URL,
  INDEXNOW_KEY, promo or Turnstile bindings. Mapbox static images use a URL
  token on Vercel. Keep that integration unbound on this isolated target pending
  approved credential handling and redaction. No alternate map provider.
- Test authenticated same-origin Next Server Actions, Google Maps, both real OG
  images and device deep links before release. Direct reads increase origin
  traffic. Verify actual CPU, capacity, freshness, upstream error contracts and
  cost before considering any rollout. Local testing cannot establish these.
- Keep production and DNS on Vercel. Stop the local runner to discard the
  experiment. If the framework upgrade later regresses, revert the change
  and restore the last verified Vercel build.

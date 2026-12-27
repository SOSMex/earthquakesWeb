# RFC-002 · Sismos MX on Workers

**Draft for an isolated evaluation.** The serving deployment and DNS stay on Vercel. Do not deploy the fixture configuration. It contains synthetic data, loopback origins, a known test value for the API guard and promo demo mode. No route, account ID, real credential, new workflow or deployment command is included.

## Reproduce on a clean Linux clone

Use Node 24 (tested on 24.24), npm, curl, setsid, Bash, Chromium system libraries and free loopback ports 46123–46126. The adapter's Wrangler runtime requires Node >=22.19. The existing Node 20 CI job does not run the Worker suite. Use npm with the checked-in package-lock as CI does. Work in a disposable clone without env files or account credentials. Installation needs the npm registry, the browser install needs Playwright's CDN and the Next build downloads public Google Fonts.

```sh
npm ci --ignore-scripts --no-audit --no-fund
export NEXT_TELEMETRY_DISABLED=1
npm run lint && npm run typecheck
npm run test:family && npm run test:review && npm run test:download
npm run test:analytics && npm run test:promo
node_modules/.bin/playwright-core install chromium --only-shell
npm run test:cloudflare
```

An existing Chromium binary can be selected with CHROMIUM_PATH. The suite runs the IndexNow challenge in its own process, without sending a submission. It starts the mock on 46123, runs the adapter (including npm run build), checks the generated HTML for a known quake, installs the static asset headers and seeds local R2. It then starts next start on 46124 and the adapter's local workerd preview on 46125. Browser requests off loopback are intercepted, including automatic store navigation. Analytics is observed at the SDK event boundary. The mobile user agents run in Chromium. No device install or dashboard event is inferred.

The suite compares both runtimes against the same assertions, including public and private routes, sitemap and JSON-LD, attribution, redirects, app association bytes, guarded data, synthetic promo and 1200×630 PNGs. A 32-GET burst uses four concurrent requests across four public routes. The mock revision changes, then after 62 seconds the suite allows a bounded stale-while-revalidate period and requires fresh data on all four routes. A local latency percentile includes I/O and is not Worker CPU time. The baseline is the upgraded Next build, not the currently deployed site.

## Proposed boundary

- [OpenNext support](https://opennext.js.org/cloudflare) excludes Next 14. The pinned adapter 1.21.2 accepts 15.5.31 as its lowest patched peer. A separate commit moves async route parameters, headers and explicit fetch cache lifetimes together. Keep React dependency changes separate from this test. Recheck the [Next support window](https://nextjs.org/support-policy) and dependency advisories before release. Review Next 16 independently.
- [OpenNext for existing apps](https://opennext.js.org/cloudflare/get-started) runs the original Next build then bundles the server with its Wrangler peer. The adapter requires Node routes, including both OG handlers. The test config explicitly pins [Node compatibility](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) and strict public fetch. No static export. Assets use the ASSETS binding. Copy the supplemental header rules to generated assets, since files served directly bypass Next headers. Preserve immutable caching only for hashed Next assets. Images binding handles optimized images.
- [Time-based ISR](https://opennext.js.org/cloudflare/caching) uses a private R2 incremental cache and a SQLite Durable Object queue with a same-Worker service binding for revalidation. No on-demand tag API is used, so no D1 tag database. The local cache-population helper can warn that its temporary worker lacks DOQueueHandler. Check the actual application export, binding and end-to-end refresh before accepting the run. Never bypass the runtime by enabling a general HTML cache rule.
- The normal build and Vercel configuration stay in place. Do not publish the local build's .open-next tree. Only after authorization, use a new access-controlled staging Worker, dedicated private cache and isolated DO namespace, with no production route, custom domain, traffic split or shared data. Confirm protection before any public endpoint. Enforce noindex at the staging access layer. Restrict egress to mocks, disable IndexNow and live promo, and replace the loopback self-origin with a tested private service binding or protected staging origin. Test this separately from ISR's WORKER_SELF_REFERENCE. Never send the existing self key to a different host or a logging service.
- Keep all server secrets in the platform secret store. Review build-time public map and store settings separately. The canonical site remains https://sismosmx.app. Use a fresh build for each environment. Review origins, CSRF headers, Secure cookies and mock backend access across the access proxy. Stop if any new service or billing action needs approval.

## Release gates and risk matrix

| Risk | Evidence needed before any traffic | Stop or recover |
| --- | --- | --- |
| High · data freshness and traffic spikes | Measure CPU, memory, cold starts, tail latency, R2 reads/writes and queue retries on protected staging with a capped replay of observed peak traffic. Inject backend timeouts and confirm recovery. | Stop on empty/stale maps, unexpected backend fan-out, quota errors or rising 5xx. Keep Vercel live. |
| High · credentials and privacy | Move the current self-key query transport behind a private binding or header before live use. Verify no URL, cookie, invite, query, claim or reference appears in logs/cache payloads. Exercise valid and expired Circle codes with a fake validator, demo and test-key promo, fault and redeem-click endpoints. | Block release if any private response is shared or any flow reaches production. Never enable raw invocation logs. |
| High · telemetry | Vercel SDK event generation survives. A standalone Worker has no Vercel insights collector. Verify an approved collector or compatible replacement end to end with sanitized paths and closed event labels per ADR-003/004. | Missing measurement blocks cutover. Avoid a blanket proxy forwarding headers, IPs, cookies or raw URLs. |
| High · SEO and app links | Verify the www redirect including static paths at the edge, AASA and assetlinks MIME, IndexNow challenge, bot-rendered metadata and OG images with a staging map. Check native iOS and Android links, keyboard focus, screen reader labels and no-JS CTAs. | Retain the existing host if a redirect, app association, canonical or accessible flow differs. |
| Medium · dependencies and costs | Check CI runtime, npm and hosting lockfile choice, adapter updates, plan, R2, DO, image and observability allowances and backup projects. Confirm no billing change is required without approval. | Keep the two commits independently reviewable. Revert the adapter first. |

Use platform aggregate metrics by response class and bounded route family. Track ISR age, timeout rate, Worker exceptions and CPU, DO contention, storage and transformation volume. Configure budget alerts before scaling. [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/) should remain disabled for request details unless redaction and retention are verified. [Vercel Analytics troubleshooting](https://vercel.com/docs/analytics/troubleshooting) describes why forwarding only a tracking script is insufficient.

## Economics and rollback

[Workers](https://developers.cloudflare.com/workers/platform/pricing/) Free allows 100k requests/day and [10 ms CPU/request](https://developers.cloudflare.com/workers/platform/limits/). Do not assume SSR or WASM cards fit. Paid starts at USD 5/account/month with 10M requests and 30M CPU ms, then USD 0.30/M requests and USD 0.02/M CPU ms. Static assets served directly avoid invocation charges. Check other Workers sharing allowances. [R2 Standard](https://developers.cloudflare.com/r2/pricing/) includes 10 GB-month, 1M Class A and 10M Class B monthly. Allow for retained build versions, [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [image transformations](https://developers.cloudflare.com/images/pricing/) separately. Free Images rejects new transforms after the included 5k/month. Confirm actual provider costs before canceling any shared plan.

Local rollback is to stop the test and discard only its disposable clone. Remote preview rollback, if separately authorized, is to disable access to that preview and retire only its dedicated resources after confirming no dependencies. Keep the previous deployment, SSL, DNS records, cache and app associations intact. For a later separately approved switch, record current DNS targets and TTLs first, assign a rollback owner, rehearse restoring the previous route, recheck privacy, fresh data, store navigation and asset bytes, and retain Vercel until the observation window closes.

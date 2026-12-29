# Existing Next app on local Workers

This checks the same route tree and assets with Next's Node server and OpenNext
under workerd. The Vercel build stays `next build`. The pinned adapter requires
Next 15.5.31 or a supported newer version. Review this framework upgrade on
Vercel independently before any traffic change.

## Reproduce

Use a clean Linux checkout, Node 24, npm, curl, setsid and Chromium. Run
`npm ci --ignore-scripts --no-audit --no-fund`, then
`CHROMIUM_PATH=/path/to/chromium npm run test:cloudflare`. Reserve loopback ports
46223–46226. The script uses the existing SEO test server and font fixture.
Browser requests outside the local app and analytics calls are blocked.
Wrangler, its cache, the revalidation queue and image transformations run locally.
Never upload this configuration, its artifacts, or the generated fixture pages.

The suite checks SSR, metadata, JSON-LD, text, headings, links, private headers,
store associations, redirects, robots, sitemap, the earthquake OG fallback and
guarded reads. It writes viewport captures to `.tmp/parity` for visual inspection.
For a three-way comparison start a clean copy of the base revision on port 46227,
built against the same test server and variables, and pass `--with-original` to
`compare.mjs` in the runner. Compare with identical fonts and image encoders
before treating pixel differences as layout regressions. The final check compares
catalog reads with a warm home page and after the 60-second ISR interval. This
does not establish how current a record is at the upstream, across data centers,
or during an outage.

## Gates before hosted testing

- Confirm the Vercel project's environment names, Preview targets and branch
  overrides. Bind only approved test equivalents through platform secret stores.
  Public build settings include the canonical site, store URLs and an authorized
  Google Maps key restricted to the test origin. Test the existing map style,
  clusters and selection, plus both Mapbox OG images, on real permitted reads.
- The catalog and alerts APIs stay on their original services. Verify isolated
  read access, the internal API self route, timeouts and error contracts. The
  current internal API uses a query credential. Keep URLs out of logs and build
  artifacts. Do not deploy with live keys, enable indexing, send analytics,
  accept claims or exercise user actions. Require access control and noindex.
- Confirm approved isolated cache, queue, images, self binding, capacity and
  budget. Measure actual CPU, origin reads, expiry, recovery and stale data
  before any rollout. No cloud resources are created by this test.
- Keep DNS and production on Vercel. To discard the experiment, stop the local
  processes and close the draft. If the framework change is later merged and
  causes a regression, revert it and restore the last verified Vercel build.

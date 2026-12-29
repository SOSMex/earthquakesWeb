# Plan
Review docs/adr/001 to 004 and docs/rfc/001. Use OpenNext with the supported Next 15 line. Keep the Vercel build command. Run lint, types, build, existing SEO assertions and local Worker comparisons including app links, DOM, metadata, screenshots, data and cache behavior. No remote resources.

Run `npm run lint`, `npm run typecheck`, `npm run build`, existing contract tests and `npm run test:cloudflare`. Check link targets and both association files. Require actual device deep-link, hosted map and protected service verification before release. See tests/next-workers/README.md for rollout gates and rollback.

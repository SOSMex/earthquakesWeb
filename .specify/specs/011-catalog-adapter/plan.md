# Web implementation and verification

Keep URL, store, analytics and promo contracts unchanged per docs/adr/001 through 004 and docs/rfc/001. Scope the change to the two internal catalog GETs, their service and page loader. Use private no-store responses and direct reads for this draft. Measure the effect on ISR and origin demand before release. Validate the HTTP and loader matrix in tests/catalog, npm run typecheck, npm run lint, all five contract suites and npm run build. Roll back both sides of the web adapter together.

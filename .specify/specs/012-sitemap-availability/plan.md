# Verification and rollback

Review docs/adr/001–004 and docs/rfc/001 for public link and analytics scope. Use one server-side GET of page one at limit 50 per origin render. Bound shared caching of successful XML to 60 seconds. Source caching is independent. Do not persist a last-good snapshot or substitute retrieval time for event time.

Run bash tests/seo/verify.sh for types, npm run lint, contract tests, npm run build and HTTP checks with loopback fixtures. Check robots, XML links, status, cache, retry hints and recovery. Revert this isolated change to restore the previous metadata route. No DNS, account, app link or hosting changes.

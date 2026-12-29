# Scope

Follow docs/rfc/001 and 002, docs/adr/001 through 004. The new module is independent of Next, store links, cookies, AASA and Android app links. Use a fixed public USGS summary and inline Natural Earth geography. Exclude indexing, redirects to stores, credentials, monitoring callbacks and mutations. Retain the previous demo version for rollback. Use node --check, node --test, Chromium and link checks for this module. Regular npm run lint and npm run build remain in web CI.

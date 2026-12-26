# Personalized Android gift invitations

Workspace RFC-050, amendment of 26 Dec 2026 (workspace-earhquakes/specs/050-promo/RFC-050.md).

## User scenarios and acceptance
1. A selected Android visitor opens an opaque link. Only a same-origin, CAPTCHA-verified claim can spend a code. Another browser cannot reuse a spent invitation.
2. The original visitor recovers the code by cookie even after exhaustion. Public traffic still uses its public pools.
3. An operator can prepare one reminder only for previously accepted invitations with available inventory, no assignment, verified free access and no prior reminder. Missing evidence excludes a candidate. No notification is sent.

## Scope and requirements
The landing owns fragment handling, recovery and the same-origin claim form. The API owns eligibility and inventory. Preserve the web URL, noindex, no-store, internal authentication and rate limits. No change to native routing, SEO, AASA, assetlinks, dashboards, caches or Workers. No identifiers in analytics or logs.

## Success criteria
One committed assignment per invitation under concurrency. Zero messages, zero real codes consumed in validation. A forwarded unused link can be claimed by its first holder. It does not prove identity.

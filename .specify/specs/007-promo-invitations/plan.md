# Plan
Read workspace RFC-050, ADRs 002, 003 and 004 and the sibling promo contract. The landing owns fragment handling, recovery and the same-origin claim form. The API owns eligibility and inventory.

## Contract
Use /promo?source=push&platform=android#invite=<64 lowercase hex>. The browser removes the fragment and sends invitation only in the claim body. The service forwards it on authenticated POST /claims. Existing visitor references recover first. Missing, unknown and consumed invitations cannot mint new push codes. Public channels never accept invitation fields. No change to lookup or analytics. SQL stores only a campaign-scoped SHA-256 digest of a random 256-bit token.

## Rollout
Keep push paused through migration 009, API, web, private digest import, inventory and device QA. Pause push before any rollback to an older issuer. Keep assignments and cookies. No bulk send or scheduler.

## Verification
npm run test:promo, npm run lint, npm run typecheck, npm run build and a mobile demo.

## Entry attribution correction · RFC-050, ADRs 003 and 004
Count a live entry before state lookup, including failures. A recovered coupon
must not erase this visit's source. Preserve the original source for claims and
store clicks. Test a push with an existing Telegram cookie, malformed fragments,
demo exclusion, duplicate effects and privacy. No new URL, database, SDK or
redemption contract. Verify promo/analytics tests, lint, typecheck and build.

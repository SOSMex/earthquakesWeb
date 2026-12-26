# ADR-004: Promo landing — session cookie and code-bearing redeem links

Status: proposed · 2026-12-25 · Amends ADR-002 and ADR-003 for `/promo` only.
Source: the cross-repository promo design and its web/API contract, kept outside this repository.

## Context

`/promo` gives one store promo code per visitor without login or email. ADR-002 says no new cookie and fixed store destinations. ADR-003 says typed, bounded analytics. The promo needs two exceptions and keeps everything else.

## Decision

1. **First cookie of the site.** `POST /api/promo` sets `__Host-smx_promo` (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, 90 days). Its value is a random opaque reference; it identifies nothing but "the browser that was given this code". It is created only when a visitor asks for the gift, never by viewing the page. Without it a reload or a return from the store would hand out a second code. Plain-HTTP local development uses `smx_promo_dev` because `__Host-` requires HTTPS.
2. **CSRF.** The handler requires `Origin` equal to the site origin and, when present, `Sec-Fetch-Site: same-origin`, plus a JSON content type. With `SameSite=Lax` no separate token is used.
3. **Redeem links.** `playRedeemUrl` and `appStoreRedeemUrl` in `src/config/stores.ts` are the only builders of a URL that carries a code. Host, path and the App Store id are fixed; the code is encoded. No query parameter of the page can change the destination.
4. **Analytics.** `trackPromoEvent` accepts only closed lists (channel, store, state, outcome, step). The code, the reference, the terms and any free text never reach analytics. `analyticsUrl` already strips `source` and `platform`.
5. **No effects on GET.** The page and `GET /api/promo` never claim and never set a cookie. Previews, robots and reloads cannot consume inventory.
6. **Dark by default.** `PROMO_MODE` is `off` unless it is exactly `demo`, or `live` with every variable present. Off means 404 on both routes.

## Consequences

- The legal notice currently says web measurement uses no cookies. That stays true (this cookie is functional, not analytics). The notice now has a "Regalos y promociones de Sismos MX Pro" section (`/legal#promo`) that names the cookie, Cloudflare Turnstile, what is stored and the promotion conditions, and the landing links to it before the CAPTCHA. The owner should read that text before `PROMO_MODE=live` is set anywhere.
- Clearing cookies or switching browser loses access to the code from the page. The page tells the visitor to save the code first.
- A cookie does not prove one person: someone can ask again from another browser. Inventory abuse is bounded by Turnstile, the API's global bucket and the optional network cap (off by default).
- The link from a push is forwardable. The page verifies no identity, so the `push` channel does not protect eligibility; the store account does.
- A click on "Canjear" or a copied code is not a redemption. Redemption, trial start and payment are read from the stores and RevenueCat.
- Any future Content-Security-Policy must allow `https://challenges.cloudflare.com` on `/promo`.

## Not changed

DNS, AASA, `assetlinks.json`, `/invite`, `/join`, `src/middleware.ts`, the Next.js version.

## Acquisition and operational signals

A missing, repeated or unknown source is direct. Direct visitors can still choose from the public offers. The assignment retains its acquisition source on reload. Store links, the no-referrer policy and the analytics URL scrubber stay unchanged.

The same-origin redeem-click POST carries only the existing cookie. The server resolves attribution from it. Fault reports accept only the landing and captcha categories, without a visitor cookie, query parameters or raw error messages. The web limits repeated fault calls per instance. The backend handles cross-instance deduplication. These optional signals must never delay store navigation. An offline browser or a complete outage can prevent reporting. A click does not establish redemption.

### RFC-050 amendment · Android push invitations
Only a live Android push claim requires a personal fragment. Read it into memory,
remove it from history and pass it through the existing CAPTCHA-protected claim.
Keep the visitor reference independent. Reloading before assignment requires
reopening the original notification. After assignment the original browser recovers
through its cookie, even without a fragment. Sharing the link can transfer its
one use, never access to the original coupon. Do not record fragments in telemetry.
Deploy the invitations API first with the push pool paused. Demo and public channels
do not accept invitation fields. Reminder selection is a separate operator step.

### Entry attribution correction · 26 Dec 2026

For a live visit, emit one best-effort `promo_entry` before the campaign GET.
Use the normalized URL channel. `link_kind=personal` means a well-formed push
fragment, never proof of identity, delivery, validity in SQL, or a tap. Other
values are missing, malformed (push), and public. A retry is not a new entry.
Do not send the fragment, URL, code, visitor identifier or message identifier.

For `promo_view`, channel now means the arriving channel even on cookie
recovery. A coupon view also includes `assignment_channel`. Successful claims,
copy, guide and redeem clicks retain their historical assignment channel and
add `entry_channel`. E.g. a push reopening a Telegram coupon gives a push entry,
a push coupon view with Telegram assignment, and a Telegram redeem click with
push entry. Inventory, cookies, SQL click attribution and demo mode are unchanged.
Do not combine historical coupon views with new ones as a single entry series.

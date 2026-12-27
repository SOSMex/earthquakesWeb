#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
export PATH="$PWD/node_modules/.bin:$PATH"
export CLOUDFLARE_CF_FETCH_ENABLED=false NEXT_TELEMETRY_DISABLED=1 WRANGLER_SEND_METRICS=false
export API_URL=http://127.0.0.1:46123 DATA_API_URL=http://127.0.0.1:46123 MONITOR_ALERTS_URL=http://127.0.0.1:46123
export SELF_SECRET=fixture-only DATA_API_KEY=fixture-only MONITOR_ALERTS_API_KEY=fixture-only PROMO_MODE=demo
# Use a clean checkout. A framework env file can otherwise override demo isolation.
if compgen -G '.env*' >/dev/null || compgen -G '.dev.vars*' >/dev/null || compgen -G 'tests/cloudflare/.dev.vars*' >/dev/null; then
  echo "Use a clean checkout without local environment files" >&2
  exit 1
fi
unset INDEXNOW_KEY MAPBOX_ACCESS_TOKEN NEXT_PUBLIC_SITE_URL NEXT_PUBLIC_IOS_APP_URL NEXT_PUBLIC_ANDROID_APP_URL
unset APP_STORE_PROVIDER_TOKEN PROMO_SERVICE_KEY PROMO_API_URL TURNSTILE_SECRET_KEY NEXT_PUBLIC_TURNSTILE_SITE_KEY
unset NEXT_PUBLIC_GOOGLE_MAPS_API_KEY NEXT_PUBLIC_GOOGLE_MAPS_ID SKIP_NEXT_APP_BUILD

tsc --skipLibCheck --target es2022 --module commonjs --outDir .tmp/cloudflare src/middleware.ts
node tests/cloudflare/middleware.cjs
node tests/cloudflare/mock.mjs &
mock=$!
stop_pair() {
  if [[ -n "${app:-}" ]]; then kill "$app" 2>/dev/null || true; wait "$app" || true; unset app; fi
  if [[ -n "${worker:-}" ]]; then kill -- "-$worker" 2>/dev/null || true; wait "$worker" || true; unset worker; fi
}
trap 'stop_pair; kill "$mock" 2>/dev/null || true' EXIT
sleep 1
kill -0 "$mock"
test "$(curl -fsS "$API_URL/revision")" = 1
opennextjs-cloudflare build --config tests/cloudflare/local.json
cp tests/cloudflare/asset-headers .open-next/assets/_headers
grep -q 'muestra-1' .next/server/app/index.html
pixels=$(mktemp -d .tmp/cloudflare/og.XXXXXXXX)
start_pair() {
  local token=$1
  local options=(--config tests/cloudflare/local.json --ip 127.0.0.1 --port 46125 --inspector-port 46126 --persist-to .wrangler/state)
  MAPBOX_ACCESS_TOKEN="$token" node --import ./tests/cloudflare/map-fetch.mjs node_modules/next/dist/bin/next start -H 127.0.0.1 -p 46124 &
  app=$!
  if [[ -n "$token" ]]; then
    setsid wrangler dev --local "${options[@]}" --var "MAPBOX_ACCESS_TOKEN:$token" &
  else
    setsid opennextjs-cloudflare preview "${options[@]}" &
  fi
  worker=$!
  for _ in {1..75}; do
    kill -0 "$worker" "$app" "$mock"
    if curl -fsS -o /dev/null http://127.0.0.1:46125/logo.svg 2>/dev/null &&
      curl -fsS -o /dev/null http://127.0.0.1:46124/logo.svg 2>/dev/null; then return; fi
    sleep 1
  done
  return 1
}
start_pair fixture-only
node tests/cloudflare/og.mjs provider "$pixels"
stop_pair
start_pair ''
node tests/cloudflare/og.mjs absent "$pixels"
rmdir "$pixels"
node tests/cloudflare/browser.mjs
node tests/cloudflare/check.mjs

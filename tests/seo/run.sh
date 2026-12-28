#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
if compgen -G '.env*' >/dev/null; then echo 'Use a clean checkout'; exit 1; fi
export NEXT_TELEMETRY_DISABLED=1 NEXT_FONT_GOOGLE_MOCKED_RESPONSES="$PWD/tests/seo/fonts.cjs"
export API_URL=http://127.0.0.1:46223 DATA_API_URL=http://127.0.0.1:46223 MONITOR_ALERTS_URL=http://127.0.0.1:46223
export PROMO_MODE=demo SELF_SECRET=fixture-only DATA_API_KEY=fixture-only MONITOR_ALERTS_API_KEY=fixture-only
unset NEXT_PUBLIC_SITE_URL INDEXNOW_KEY MAPBOX_ACCESS_TOKEN PROMO_SERVICE_KEY PROMO_API_URL
node tests/seo/mock.mjs &
mock=$!
trap 'kill "$mock" ${app:-} 2>/dev/null || true' EXIT
sleep 1
kill -0 "$mock"
npm run build
node_modules/.bin/next start -H 127.0.0.1 -p 46224 &
app=$!
for _ in {1..30}; do
  kill -0 "$mock" "$app"
  if curl -fsS -o /dev/null http://127.0.0.1:46224/logo.svg 2>/dev/null; then break; fi
  sleep 1
done
node tests/seo/http.mjs
python3 tests/sitemap/check.py

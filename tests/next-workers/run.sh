#!/usr/bin/env bash
set -euo pipefail
script=$(realpath "$0")
cd "$(dirname "$script")/../.."
if compgen -G '.env*' || compgen -G '.dev.vars*' || compgen -G 'tests/next-workers/.dev.vars*' || compgen -G 'tests/next-workers/.env*'; then
  echo 'Use a clean checkout without application variables.' >&2
  exit 1
fi
if [[ ${1:-} != --isolated ]]; then
  exec env -i PATH="$PATH" HOME="$HOME" CHROMIUM_PATH="${CHROMIUM_PATH:-}" bash "$script" --isolated
fi
export PATH="$PWD/node_modules/.bin:$PATH"
export CLOUDFLARE_CF_FETCH_ENABLED=false WRANGLER_SEND_METRICS=false NEXT_TELEMETRY_DISABLED=1
export NEXT_FONT_GOOGLE_MOCKED_RESPONSES="$PWD/tests/seo/fonts.cjs"
export API_URL=http://127.0.0.1:46223 DATA_API_URL=http://127.0.0.1:46223 MONITOR_ALERTS_URL=http://127.0.0.1:46223
export SELF_SECRET=fixture-only DATA_API_KEY=fixture-only MONITOR_ALERTS_API_KEY=fixture-only PROMO_MODE=demo
config=tests/next-workers/local.json
node tests/seo/mock.mjs &
mock=$!
cleanup() {
  if [[ -n "${worker:-}" ]]; then kill -- "-$worker" 2>/dev/null || true; fi
  kill "$mock" ${app:-} 2>/dev/null || true
}
trap cleanup EXIT
sleep 1
kill -0 "$mock"
opennextjs-cloudflare build --config "$config"
cp tests/next-workers/asset-headers .open-next/assets/_headers
next start -H 127.0.0.1 -p 46224 &
app=$!
setsid opennextjs-cloudflare preview --config "$config" --ip 127.0.0.1 --port 46225 --inspector-port 46226 --persist-to .wrangler/state &
worker=$!
for _ in {1..75}; do
  kill -0 "$mock" "$worker" "$app"
  if curl -fsS -o /dev/null http://127.0.0.1:46224/logo.svg 2>/dev/null &&
     curl -fsS -o /dev/null http://127.0.0.1:46225/logo.svg 2>/dev/null; then break; fi
  sleep 1
done
node tests/seo/http.mjs
node tests/next-workers/compare.mjs

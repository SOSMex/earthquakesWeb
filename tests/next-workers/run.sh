#!/usr/bin/env bash
set -euo pipefail
script=$(realpath "$0")
cd "$(dirname "$script")/../.."
for dir in . tests/next-workers worker; do
  if compgen -G "$dir/.env*" >/dev/null || compgen -G "$dir/.dev.vars*" >/dev/null; then
    echo 'Use a clean checkout without application variables.' >&2
    exit 1
  fi
done
if [[ ${1:-} != --isolated ]]; then
  exec env -i PATH="$PATH" HOME="$HOME" CHROMIUM_PATH="${CHROMIUM_PATH:-}" bash "$script" --isolated
fi
export PATH="$PWD/node_modules/.bin:$PATH"
export CLOUDFLARE_CF_FETCH_ENABLED=false WRANGLER_SEND_METRICS=false NEXT_TELEMETRY_DISABLED=1
export NEXT_FONT_GOOGLE_MOCKED_RESPONSES="$PWD/tests/seo/fonts.cjs"
config=tests/next-workers/local.json
mkdir -p .tmp
work=$(mktemp -d "$PWD/.tmp/worker.XXXXXX")
echo "Test output: $work"
umask 077
# Generate markers only for this run. No Vercel or Cloudflare credentials.
node -e 'for(const key of ["DATA_API_KEY","MONITOR_ALERTS_API_KEY","SELF_SECRET"]) console.log(key+"=synthetic-"+require("node:crypto").randomUUID())' > "$work/.env"
cleanup() {
  if [[ -n "${worker:-}" ]]; then kill -- "-$worker" 2>/dev/null || true; fi
  kill ${mock:-} ${app:-} 2>/dev/null || true
  rm -f "$work/.env"
}
trap cleanup EXIT
SISMOS_WORKER_BUILD=1 opennextjs-cloudflare build --config "$config" > "$work/build.log" 2>&1 || {
  tail -30 "$work/build.log" >&2
  exit 1
}
cp tests/next-workers/asset-headers .open-next/assets/_headers
wrangler deploy --dry-run --config "$config" --outdir "$work/bundle" > "$work/bundle.log" 2>&1
TEST_MONITOR_KEY="$(sed -n 's/^MONITOR_ALERTS_API_KEY=//p' "$work/.env")" TEST_DATA_KEY="$(sed -n 's/^DATA_API_KEY=//p' "$work/.env")" node tests/seo/mock.mjs > "$work/mock.log" 2>&1 &
mock=$!
sleep 1
kill -0 "$mock"
# Node uses the previous application boundary for comparison. The Worker can
# reach only the .NET boundary, never a Node proxy or its authentication URL.
API_URL=http://127.0.0.1:46223 DATA_API_URL=http://127.0.0.1:46223 DATA_API_KEY="$(sed -n 's/^DATA_API_KEY=//p' "$work/.env")" next start -H 127.0.0.1 -p 46224 > "$work/node.log" 2>&1 &
app=$!
setsid wrangler dev --local --config "$config" --env-file "$work/.env" --ip 127.0.0.1 --port 46225 --inspector-port 46226 --persist-to "$work/state" --log-level error > "$work/worker.log" 2>&1 &
worker=$!
for _ in {1..75}; do
  kill -0 "$mock" "$worker" "$app"
  if curl -fsS -o /dev/null http://127.0.0.1:46224/logo.svg 2>/dev/null &&
     curl -fsS -o /dev/null http://127.0.0.1:46225/logo.svg 2>/dev/null; then break; fi
  sleep 1
done
node tests/next-workers/contract.mjs "$work"
node tests/seo/http.mjs
node tests/next-workers/compare.mjs
node tests/next-workers/contract.mjs "$work" --scan

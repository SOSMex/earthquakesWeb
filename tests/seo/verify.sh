#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
export NEXT_TELEMETRY_DISABLED=1
node_modules/.bin/tsc --skipLibCheck --target es2022 --module commonjs --outDir .tmp/seo src/lib/quake-metadata.ts
for zone in UTC America/Mexico_City Asia/Tokyo; do
  TZ="$zone" node tests/seo/check.cjs
done
if [[ "${1:-}" == --helpers-only ]]; then exit 0; fi
npm run typecheck
npm run lint
for suite in family review analytics download promo; do npm run "test:$suite"; done
bash tests/seo/run.sh

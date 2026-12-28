#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
export NEXT_TELEMETRY_DISABLED=1
node_modules/.bin/tsc --skipLibCheck --target es2022 --module commonjs --outDir .tmp/seo src/lib/quake-metadata.ts
TZ=UTC node tests/seo/check.cjs
TZ=Asia/Tokyo node tests/seo/check.cjs
npm run typecheck
npm run lint
for suite in family review analytics download promo; do npm run "test:$suite"; done
bash tests/seo/run.sh

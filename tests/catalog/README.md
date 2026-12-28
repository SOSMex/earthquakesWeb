# Catalog compatibility tests

Run on Linux with Node 24 and npm 10 in a clean checkout without environment files.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node tests/catalog/loopback.cjs
```

The test binds an ephemeral HTTP origin and starts the Next dev server on loopback. It supplies synthetic keys, mock fonts and no indexing key. It also runs the page loaders in Node against that Next server. Successful payloads must retain the existing pagination and detail shapes. A documented miss permits the existing lookup fallback. A failed read, gateway 404 or malformed payload must never look like an empty list or missing detail. The five-second mock disconnect makes the old timeout behavior reproducible. The patched origin budget is three seconds.

To reproduce the original failure, install the same dependencies in another clean checkout of the PR base, then run `node ../candidate/tests/catalog/loopback.cjs --baseline` from that checkout with the path adjusted to this script. This mode expects the old 500 on latest and 200 on detail when the origin returns either 404 or 503.

The assertions cover the two HTTP handlers and page loader decisions. Check final HTML status, error rendering, CDN behavior, origin demand and cache policy separately before release. The direct reads in this draft can bypass page regeneration.

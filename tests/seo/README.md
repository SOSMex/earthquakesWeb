# Review the earthquake metadata change

Run on a clean checkout without production environment files, with Node 20 or 24, npm 10 and local ports 46223 and 46224 available.

```sh
npm ci --ignore-scripts --no-audit --no-fund
bash tests/seo/verify.sh
```

The suite runs the helper in UTC, America/Mexico_City and Asia/Tokyo, then checks types, lint and five existing contracts. Web quality runs the same helper checks with `bash tests/seo/verify.sh --helpers-only` and keeps the regular build. The separate seo-ssr job runs `bash tests/seo/run.sh` on a fresh GitHub-hosted runner without uploaded artifacts. The Next build uses a synthetic feed, substitute fonts and no indexing key. HTTP checks cover the two titles, the canonical URLs, JSON-LD, the statistics end date and the home collection. Keep the fixture build private.

The minute distinguishes nearby observations without promising unique titles for two equal-magnitude events in the same place and minute. The replacement JSON-LD attributes an observation to the SSN and retains coordinates and time. The previous event-only properties are omitted. Community details remain visible on the page. No claim about search ranking or rich result eligibility follows from these tests. Statistics retain the existing 30-day difference between endpoints. The page displays both midnight boundaries in Mexico City time. Date-only queries include the final midnight, excluding later records that day. The mock checks the query range and the HTTP test requires a rendered summary as well as the label.

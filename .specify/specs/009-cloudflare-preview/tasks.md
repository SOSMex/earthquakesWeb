# Preview tasks
- [x] T001 Upgrade compatible Next and validate the Node baseline
- [x] T002 [US1] Exercise fresh data, cards and a burst in tests/cloudflare
- [x] T003 [US2] Verify private responses and mock backend isolation
- [x] T004 [US3] Verify store links, association files and analytics
- [x] T005 [US4] Document reproduction, risks, rollback and unmet checks

## Local evidence
- Node 24.24, npm clean install with lifecycle scripts off. Lint and typecheck passed. Family 8, review 11, download 26, analytics 18 and promo 36 passed.
- OpenNext 1.21.2, Next 15.5.31, Wrangler 4.177.0. Local build, middleware challenge in isolation, 24 HTTP checks per runtime, three Chromium profiles and four-route ISR refresh passed. Synthetic burst 32/32 successful with four in flight and observed loopback p95 of 66 ms. Local dry run 8583.40 KiB, gzip 2046.08 KiB.
- The emulator used placeholder Request.cf data after a metadata timeout. The cache-population helper warned about a missing internal DO export on its temporary worker. The actual Worker exported DOQueueHandler and the fresh fixture appeared on all four paths. Neither result proves capacity on the public network.
- Open release gates, costs, risks and rollback are listed in docs/rfc/002-workers-preview.md. No live deployment or production calls are part of the acceptance suite.

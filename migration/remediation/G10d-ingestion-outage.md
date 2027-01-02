# G10d · Recover after a refused page hit

2 January 2027 · [#357](https://github.com/lukonik/ghostflare/issues/357) · Phase 8.5 · Requires #37 and #38 · [Open scope](../gaps.md#g10)

## What the comparison showed

A reader opened article A, followed its ordinary link to B and revisited A. A dedicated [loopback collector](../../packages/parity/analytics-ingestion-sink.ts) refused the first valid event before insertion. Both sites kept the heading and body visible for six uninterrupted seconds. One attempt reached the collector in that interval. After recovery the two navigations each made one new attempt.

| Navigation | Ingestion response on both sites | Rows after the response |
| --- | --- | --- |
| A | 503 | None |
| B via the link | 202 | B |
| A revisited | 202 | B, A |

The documents and original tracker scripts each loaded with 200. The three event IDs differed. Reopening SQLite read only B then A with matching events, publication, article and November 16 UTC date. The Worker public post ID follows the [existing mapping](../../apps/worker/src/analytics/identity.ts) checked separately from Ghost’s post UUID. Each site uses its own identifiers.

Ghost schedules a visible hit after 300 ms, handles a refused response and has a five-second timeout. The [Worker tracker](../../apps/worker/src/analytics/tracker.js) schedules a hit with the same delay and timeout and ignores the HTTP result. The guest fixture changes only the reporting fixture’s tracker destination before deferred execution. It uses fixed browser time for the bucket and a real elapsed interval for retry observation. A separate redirect-disabled OPTIONS got 204 and the expected origin, method and headers. Browser interception can bypass OPTIONS, so browser preflight frequency is unknown.

The separate reporting outage still permits ingestion. Keep its empty Ghost KPIs and Worker alert distinct from this result. No claim covers later retries, console messages, visitor grouping, live ingestion, charts or mail pixels.

## Reproduce

The [comparison](../../packages/parity/test/analytics-ingestion-outage.test.ts) follows [ghost-stats.js](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/src/ghost-stats/ghost-stats.js), [ghost-stats.test.js](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/frontend/public/ghost-stats.test.js), [ghost_head.js](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/helpers/ghost_head.js). Use the [workspace prerequisites](../../docs/workspace.md) with Chrome, disposable Ghost 6.85.0 and local D1. Leave ports 28610–28612 free for the scenario. Keep mail, provider traffic and browser access local. Use a sealed reference network, synthetic accounts and a private directory for results. Never publish raw output, captures or credentials.

Run from the repository root with `PARITY_TARGET` and `PARITY_WORKER` unset. After the reference sequence, run `pnpm build`, set `PARITY_WORKER=1` and repeat the sequence. Each command starts a fresh fixture. Inspect the expected failures individually.

```sh
pnpm parity test/analytics-ingestion-outage.test.ts --mode strict
pnpm parity test/analytics-ingestion-outage.test.ts --mode changed-persistence
pnpm parity test/analytics-ingestion-outage.test.ts --mode changed-identity
pnpm parity test/analytics-ingestion-outage.test.ts
pnpm parity test/publication-analytics.test.ts
```

Adding the refused hit to a copy of the reopened rows failed the storage check. Reusing its identity on the third attempt failed the uniqueness check. Both failures occurred independently on each site. Strict and restored runs agree on both sites.

## Independent review

Independent review led to full request header checks and a response-stage redirect guard. In a separate Chrome check against a disposable loopback server, one clean POST arrived. A request with a synthetic cookie and another with a synthetic authorization header were blocked. A 302 never reached its destination. This comparison changes no production behavior and approves no exception.

# Track newsletter links around a long destination

2 January 2027 · [#355](https://github.com/lukonik/ghostflare/issues/355) · [G10c](../gaps.md#g10) · Requires #38

**One oversized destination changed the entire Ghost message. The Worker continued tracking its two neighbors.** All three editions reached the isolated local receiver in one accepted attempt each.

## Results

The [Ghost redirects schema](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/schema.ts#L2635-L2639) limits the destination to 2,000 characters. The [email renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L675-L701) adds source attribution before requesting a tracking URL. [Worker registration](../../packages/database/src/newsletter-events.ts) skips oversized placements individually. The [test](../../packages/parity/test/newsletter-link-length.test.ts) sizes distinct ASCII destinations after accounting for the publication reference. It verifies that reference on a short control first.

| Tagged lengths in message order | Ghost 6.85.0 with SQLite | Worker with local D1 |
| --- | --- | --- |
| 80 | One tracked link and one reader | Same |
| 1,999 / 2,001 / 2,000 | All three direct, first row registered but unused, zero readers | First and last tracked, middle direct, two rows and one reader |
| 1,999 / 2,000 / 2,000 | All three tracked, three rows and one reader | Same |

The same synthetic member received all editions. The test checked the exact labels, ordering and original direct destinations in captured mail. For every tracking link it verified the publication origin, absence of credentials and fragments, local path, member query and corresponding registered destination before making two local GETs. Both returned 302 with the expected tagged Location. Each tracked placement counted once and each edition with clicks counted one distinct reader. External destinations were never requested.

## Reproduce the earlier result

These commands describe the comparison at [the earlier revision](https://github.com/lukonik/ghostflare/commit/1d78f0ce2024af3889321c2539c7d69f4b47b569). The Worker now keeps all links direct when an eligible tagged destination exceeds the limit. For the current checks see [#367](G10c-oversized-link-fallback.md#reproduce).

Use the [local delivery fixture](../../docs/workspace.md#test-newsletter-delivery) in an isolated environment. Keep the local mailbox and bulk receiver on loopback and deny outbound delivery. Keep payloads, signed links, identifiers and logs private. Leave PARITY_TARGET unset. Run with PARITY_WORKER unset on Ghost first, then after `pnpm build` with PARITY_WORKER=1.

~~~sh
pnpm parity test/newsletter-link-length.test.ts --mode strict
pnpm parity test/newsletter-link-length.test.ts --mode changed-middle
pnpm parity test/newsletter-link-length.test.ts --mode changed-neighbor
pnpm parity test/newsletter-link-length.test.ts
pnpm parity test/newsletter-analytics.test.ts
pnpm --filter @ghostflare/database test test/newsletter-performance.test.ts
~~~

Strict mode requires the Ghost fallback and fails on the Worker only for the 2,001 case. Normal mode checks the separate measured outcomes. Flipping the copied middle tracking flag and incrementing the first row's copied count each caused a separate failure. Both restored runs passed.

Independent review checked the strict comparison, individual expected rows, redirect restrictions and local delivery boundary. Keep the fallback difference open. Other database engines, scheduling, cancellations, larger audiences, placement caps and production provider behavior remain separate.

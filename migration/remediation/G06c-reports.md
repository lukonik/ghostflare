# G06c · Traffic report identifiers

23 December 2026 · [#64](https://github.com/lukonik/ghostflare/issues/64) · [Audit proposal](../audit/follow-ups.md#g06--reader-access-and-caching) · [Analytics gaps](../gaps.md#g10)

## Scope and source

Staff use `post_uuid` to match visits to a post or page and request visitor counts. The same UUID can open a saved preview after withdrawal. [Stories 10, 11, 14 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and [ADR 0004](../../docs/adr/0004-preserve-ghost-behavior.md) require the staff reporting contract and the distinction between an ordinary URL and a preview. The [preview comparison](G06c.md) covers published Content reads and later edits. [Discussion reads](G06c-comments.md) remain a separate route.

- Ghost 6.85.0 emits the post or page UUID in [getTinybirdTrackerScript](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/helpers/ghost_head.js#L327-L359) and skips previews. [ContentStatsService](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/stats/content-stats-service.js#L238-L299) retains that identifier while resolving the title, type and record ID by UUID. It checks the current pathname separately.
- [PostsStatsService](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/stats/posts-stats-service.js#L1244-L1305) requires publication for the single-post report. [Batch counts](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/stats/posts-stats-service.js#L1660-L1689) use the requested UUIDs. The [permissions tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/stat-permission.test.ts) distinguish staff from integrations.
- The Worker derives a [reporting key](../../apps/worker/src/analytics/identity.ts) from the record ID. The [D1 lookup](../../packages/database/src/analytics.ts) includes historical records by ID or UUID and only published rows by slug. The [staff endpoint](../../apps/worker/src/analytics/index.ts) translates between those keys. [Admin](../../apps/worker/src/admin/analytics/index.tsx) uses the record ID for report links and derives the provider key for direct chart requests.

## Reproduction

Use the [workspace](../../docs/workspace.md) and [reference](../../docs/reference.md) prerequisites. Unset `PARITY_TARGET`. The [identifier comparison](../../packages/parity/test/report-uuid.test.ts) uses ports 2690–2692 for Ghost, its local mailbox and the [isolated provider](../../packages/parity/analytics-provider.ts). Two synthetic visitors open a post and one also visits a page on 16 November 2026 UTC. Compare identifiers within each publication. Generated values differ across installations.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/report-uuid.test.ts --mode changed --testTimeout=240000
  PARITY_WORKER=$target pnpm parity test/report-uuid.test.ts test/publication-analytics.test.ts --testTimeout=240000
  PARITY_WORKER=$target pnpm parity test/admin-tokens.test.ts -t 'Publication-issued integration' --testTimeout=240000
done
node migration/audit/content.mjs
node --test migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

## Expected and observed

Ghost passed the first comparison after correcting a fixture error in the Fetch response status check. On [6e2ba41](https://github.com/lukonik/ghostflare/commit/6e2ba415ca1c5c7c8a9624c839f9726ec3007b0b) the Worker failed **eight UUID assertions**. Its top-content response returned the provider key for both records, with and without the Admin UUID filter, before and after withdrawal. Record IDs, counts and path availability agreed. The correction substitutes the stored UUID only after the event key resolves to a record. It keeps the existing provider requests and permission checks.

| Request | Ghost 6.85.0 | Corrected local Worker |
| --- | --- | --- |
| Public Source page loads | The tracker and all three events carry the corresponding Admin UUID | A separate reporting UUID is stable across both visitors. Neither the tracker nor the tested provider queries contain the preview UUID |
| Owner reads `stats/top-content/` with no filter, each Admin UUID and an unknown UUID | Both records, the matching record and no records respectively. UUID, ID, title, type and path agree with the publication. Two visits for the post and one for the page | Same |
| Batch visitor counts | Two entries keyed by Admin UUID. No entry for the unknown UUID | Same |
| Live and withdrawn reports | The post has two visitors and ranks with two views. Pages stay out of the post ranking. Withdrawal removes the post from the ranking and empties the individual report. History and batch counts remain. Both paths change from available to unavailable | Same |
| Anonymous reader after withdrawal | Both permalinks return 404. Fresh requests for saved previews return 200 with their own text. No tracker or additional event | Same |
| [Staff role comparison](../../packages/parity/test/publication-analytics.test.ts) and [integration check](../../packages/parity/test/admin-tokens.test.ts) | All six staff roles get the published post UUID. Anonymous and integration top-content reads return 403. Anonymous batch counts also return 403 | Same |

Changed mode substitutes a missing UUID in the two withdrawn post comparisons. Both targets failed the filtered and unfiltered assertions and passed the restored run. The browser checks use a separate viewer from the Owner. No production analytics service received events.

## Provider identifiers

**Needs a maintainer decision.** Ghost uses a single UUID for reports, public events and previews. A recipient can retain that identifier and open a saved preview after withdrawal, including later edits. The Worker uses a separate identifier for tracking. A client joining raw provider rows to Admin records by UUID would have to translate it. The built-in charts already do so. This safeguard concerns the tracker only. Published Content responses and requested comment relations can still reveal the preview UUID. Use a new, never-published draft for private work.

Using the Admin UUID for tracking would restore direct joins and send the preview identifier to the collector. Retaining the separate key requires an approved difference for direct consumers. No exception has been granted. [Importing an existing publication](../../docs/specs/ghostflare-migration.md#out-of-scope) is outside scope. This comparison concerns new traffic on each installation.

## Review and limits

Independent review confirmed that the response uses the event identity independently of the path. Staff report links use the record ID and direct chart queries keep the provider key. Review prompted distinct preview text for the two records to catch swapped previews. Deleted records, unmatched provider rows, hosted ingestion, non-UTC periods and distributed caches were outside these checks.

The visual reviewer compared seven Owner screenshot pairs at 1280 × 720. Both showed three unique visitors, seven publication views, four post views and corresponding empty states. Ghost showed zeros during an outage and returned to Overview without a configured provider. The Worker offered Retry for the outage and explained the missing configuration on the Web traffic screen. Layout, navigation, filters and sharing controls still differ. The Ghost site icon failed to load. Mobile and keyboard behavior were outside the comparison. See [G10](../gaps.md#g10) and [G15](../gaps.md#g15).

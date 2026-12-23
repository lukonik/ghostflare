# G12b · Content API recommendation directory

23 December 2026 · [#56](https://github.com/lukonik/ghostflare/issues/56) · [Audit proposal](../audit/follow-ups.md#g12--api-and-routing) · [G12](../gaps.md#g12)

[Story 22](../../docs/specs/ghostflare-migration.md#integrations-and-maintenance) and [ADR 0004](../../docs/adr/0004-preserve-ghost-behavior.md) require the keyed directory used by [Portal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L133). This comparison extends #19, #31, #39 and [#53](G12a.md). The [search indexes](G12b.md) and [newsletter directory](G12b-newsletters.md) retain their earlier evidence.

## Source and fixture

- The [public endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/recommendations-public.js) accepts limit, page, order and filter. The [controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/recommendations/service/recommendation-controller.ts#L143) counts the full directory before listing matches. The [repository](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/recommendations/service/bookshelf-recommendation-repository.ts) loads counts for ordering and drops rows that fail [entity validation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/recommendations/service/recommendation.ts).
- The [Ghost tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/content/recommendations.test.js) populate seven records directly. The [paired test](../../packages/parity/test/content-recommendations.test.ts) inserts synthetic recommendations and events into each disposable database. Each client uses its site's key. No request fetches the recommended sites.
- [Migration 0027](../../packages/database/migrations/0027_content_recommendations.sql) adds an empty directory and two event tables. The [D1 reader](../../packages/database/src/recommendations.ts) selects a page and counts all rows in one batch. The [HTTP handler](../../apps/worker/src/posts/content-api.ts) rechecks D1 before comparing validators because these records have no publication cache revision. [Local database checks](../../packages/database/test/recommendations.test.ts) cover 201 rows, invalid URLs, text boundaries, rollback, member removal and aggregate counts.

## Expected and observed

| Request or state | Ghost 6.85.0 | Local Worker |
| --- | --- | --- |
| [Protocol](../../packages/parity/test/content-protocol.test.ts) on the empty directory | GET and bodyless HEAD return 200, preflight 204, all with wildcard origin. No key gives 403 and an invalid key gives 401. Slashless reads redirect with the query | [6da1554](https://github.com/lukonik/ghostflare/commit/6da1554ee4a8c5fb5803d329914167df95905797) returned 404 on GET and HEAD. Both assertions now pass, including version, cache policy, lengths and conditional 304s |
| Empty, seven entries and an invalid eighth entry | Zero pages when empty. Five then two, newest first. Both one-click states appear. An empty title consumes a slot, leaving four displayed and eight counted | Same, including past-end neighbors and zero page or limit metadata |
| Portal limit 100 and a later edit | Ten fields with absolute URLs, null empty text and whole-second UTC dates. A current validator gives 304 and the previous one gives 200 with the edited title | Same fields and no event identifiers. A previous empty response also refreshes after seeding |
| Order, projections and filters | Ignore fields and include. Sorting by clicks or subscribers adds only the corresponding aggregates. Two matching rows and zero matches both retain total seven | Same on title and count order, boolean aliases and indexed filters. No count from include alone |
| 101 rows, including 94 tied times | Limits 100, 101 and all return the first 100 IDs then the final ID once | Same order, page sizes, totals and neighbors |
| Invalid options | 422 on invalid page, limit, order field or direction. Malformed filters give 400 FILTER_SYNTAX. Unknown columns give 500 UNEXPECTED_ERROR | Same types, contexts and codes. The Worker returns the generic error without querying an unknown column |

## Review and limits

The first comparison treated the order error context as the message. Correcting that expectation preserved the observed distinction on both targets. Independent review then found that joining incomplete filter strings before parsing could turn them into one valid expression. For example, `filter=id:[abc&filter=def]` returned 400 on Ghost and 200 on the intermediate Worker for both recommendations and newsletters. [Ghost](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/prepare-filter.ts) parses each [input](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/api-framework/src/shared-options.ts) before combining expressions with OR. The [shared regression checks](../../packages/parity/directory-filters.ts) cover split lists, quotes and parentheses, empty scalars and array entries and valid alternatives. The reviewer repeated 153 recommendation and eight newsletter requests on each site. Responses matched after the correction, excluding generated error IDs.

Both sites detected an injected member identifier and a repeated page-one ID on page two. The [audit](../audit/content.mjs) rejected a simulated recommendation 404. The restored comparisons passed. Of 24 observations, 21 agree. The three G12c listings still give 400 at limit 101 where Ghost gives 200.

The directory starts empty on an upgraded publication. Management, metadata retrieval, notifications and tracking still need G17e work. The [query limits](../../packages/database/README.md#content-api-recommendations), hosted D1, distributed caching, valid Content member tokens and interactive Portal behavior remain outside this comparison. G12b still needs an active offer. No new exception.

## Reproduce

Use the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md) prerequisites. Leave PARITY_TARGET unset. The directory uses loopback port 2652. Changed runs should fail on an injected member identifier, a duplicated boundary entry and a substituted 404 in the audit. Run the restored comparisons separately.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/content-recommendations.test.ts --mode changed --reporter=verbose --testTimeout=180000
  PARITY_WORKER=$target pnpm parity test/content-recommendations.test.ts test/content-newsletters.test.ts test/content-protocol.test.ts --reporter=verbose --testTimeout=180000
  PARITY_WORKER=$target pnpm parity test/newsletter-limit.test.ts test/content-search-index.test.ts test/search-index-limit.test.ts test/content-client.test.ts --reporter=verbose --testTimeout=240000
done
pnpm --filter @ghostflare/database test test/recommendations.test.ts --maxWorkers=1
node migration/audit/content.mjs --changed-recommendations
node migration/audit/content.mjs
node --test migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

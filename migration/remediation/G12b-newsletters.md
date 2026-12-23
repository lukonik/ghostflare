# G12b · Content API newsletter directory

23 December 2026 · [#55](https://github.com/lukonik/ghostflare/issues/55) · [Audit proposal](../audit/follow-ups.md#g12--api-and-routing) · [G12](../gaps.md#g12)

[Story 22](../../docs/specs/ghostflare-migration.md#integrations-and-maintenance) and [ADR 0004](../../docs/adr/0004-preserve-ghost-behavior.md) require existing clients to read the newsletter directory. [Portal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L62) fetches it with the publication key and `limit=100`. This comparison extends #19, #31, #39 and the [#53 browser protocol](G12a.md). [Search](G12b.md) remains covered by #54.

## Source and scope

- The [controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/newsletters-public.js) passes browse options to [Newsletter.findPage](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/newsletter.js). The model enforces active status. The [filter and order guards](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/api-filter-utils.ts) restrict queries to [public fields](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/newsletters.js). The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/content/newsletters.test.js) cover archived rows and private options.
- The [Worker](../../apps/worker/src/posts/content.ts) applies the requested projection to the eleven fields selected by the [D1 directory](../../packages/database/src/newsletter-directory.ts). D1 reads the filtered count and page in one batch. The [Content handler](../../apps/worker/src/posts/content-api.ts) computes validators from fresh reads because newsletter changes do not advance the publication cache revision.
- [Migration 0026](../../packages/database/migrations/0026_content_newsletters.sql) adds sender email and dates after 0025. Earlier rows have no recorded sender or dates. Their sender defaults to null and both timestamps use the migration time. The [D1 tests](../../packages/database/test/newsletter-directory.test.ts) check retained subscriptions, IDs and event history, denied and failed writes, ordering, filters, 201 entries and an archive change.

## Expected and observed

| Operation | Ghost 6.85.0 | Local Worker |
| --- | --- | --- |
| [Audit](../audit/content.mjs) and [protocol](../../packages/parity/test/content-protocol.test.ts) | Keyed GET and bodyless HEAD give 200. OPTIONS gives 204. All three allow wildcard origin. Slashless 301 retains the query. Missing and invalid keys give 403 and 401 | [e241b0a](https://github.com/lukonik/ghostflare/commit/e241b0a8634f24cb1ccd6a9eb88678d63aff91ec) gave 404 on GET and HEAD and 204 on OPTIONS. The corrected responses match, including version, cache headers, validators and byte counts |
| [Portal query](../../packages/parity/test/content-newsletters.test.ts) before and after Owner adds a second list | One active list. Current validator gives 304. Previous validator gives 200 and two lists after the write | Same. Each site's second ID and UUID match its Admin write. Compare generated timestamps by UTC wire format |
| Paid visibility, public sender, private reply address and archive | A keyed reader sees both active rows, including the paid list and sender email. No archived slug, status or reply address appears. A private-only projection gives two empty objects | Same. Both fixtures use local SQL for paid visibility, sender and an archived row. Ghost also has the private reply address. Worker Admin has no corresponding editor |
| Filtering, projections and ordering | Ignore private filters and order clauses. Preserve the public part of a mixed filter. Honor repeated and indexed fields, qualified filters and name order. A malformed public order suppresses the default on SQLite | Same. An archived slug yields zero matches. A page beyond two pages retains both neighbor numbers. Empty results have one page |
| Invalid requests | Malformed filter gives 400 FILTER_SYNTAX. Bad page, numeric limit or order characters give 422. Boolean fields in an array give 400. Boolean true as the order produces a 500 UNEXPECTED_ERROR | Same error types, messages, contexts and codes. The last response reproduces a Ghost error directly |
| [101 active lists and one archive](../../packages/parity/test/newsletter-limit.test.ts) | Limits 100, 101 and all each return 100 then one, with the archive excluded before counting. Equal sort positions use creation time then ID | Same exact slugs and pagination on both pages. The final row differs between a withheld private clause and a malformed public clause |

## Review and limits

Independent review caught ignored bracketed options and incorrect boolean handling. A three-row comparison distinguished a malformed public sort from a restricted one when insertion order differed from display order. The intermediate Worker failed the expanded projection and last-page assertions. The reviewer repeated 125 requests against three active rows and one archive. All compared statuses, projections or ordered slugs, paging and error details matched after correction.

Both targets rejected an altered response containing the archive and private reply address and a duplicated final slug. The audit rejected a substituted newsletter 404. Restored checks passed. The [query limits](../../packages/database/README.md#content-api-newsletters), arbitrary nested objects, hosted D1 and distributed cache behavior, valid Content member tokens and full newsletter administration remain outside this result. Recommendations and active offers still need G12b comparisons. No new exception.

## Reproduce

Use the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md) prerequisites. Leave PARITY_TARGET unset. The new cases use loopback ports 2644 and 2648. Run the altered controls separately and expect failures at the named comparisons.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/content-newsletters.test.ts test/newsletter-limit.test.ts --mode changed --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/content-newsletters.test.ts test/newsletter-limit.test.ts test/content-protocol.test.ts --reporter=verbose --testTimeout=180000
  PARITY_WORKER=$target pnpm parity test/content-search-index.test.ts test/search-index-limit.test.ts test/content-client.test.ts test/newsletter-roles.test.ts test/member-portal.test.ts test/newsletter-preview.test.ts --reporter=verbose --testTimeout=240000
done
pnpm --filter @ghostflare/database test test/newsletter-directory.test.ts --maxWorkers=1
node migration/audit/content.mjs --changed-newsletters
node migration/audit/content.mjs
node --test migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

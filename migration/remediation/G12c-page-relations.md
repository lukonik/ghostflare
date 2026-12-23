# G12c · Page tags and authors in the Content API

23 December 2026 · [#65](https://github.com/lukonik/ghostflare/issues/65) · [G12](../gaps.md#g12) · [Audit proposal](../audit/follow-ups.md#g12--api-and-routing)

An integration that needs the actual tags or authors on a single page should request `id` or `url` in its field list. With `fields=uuid,title&include=tags`, a lookup by ID returns `tags: []` even on a tagged page. With `fields=uuid&include=authors`, a lookup by slug omits `authors`. The [#62 review](G06c.md#review-and-limits) found both differences after the [#57 listing checks](G12c.md).

## Scope and source

[Stories 9, 12 and 22](../../docs/specs/ghostflare-migration.md#user-stories) and [ADR 0004](../../docs/adr/0004-preserve-ghost-behavior.md) require Ghost's field selection and error responses for existing clients. The comparison uses the keyed anonymous view of a published page. Its publication status and access rules apply before projection.

- Ghost 6.85.0 [page tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/content/page-fields.test.ts#L29-L56) exercise browse and ID includes. The [controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/pages-public.js) uses separate [collection and single-record queries](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/base/plugins/crud.js#L118-L227). Browse fetches the ID before projecting the result. A single read retains the lookup key.
- Selecting a URL [loads the ID for routing](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/input/utils/url.js#L87-L141). [The output mapper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/utils/url.js#L61-L75) checks URL selection for nested links. [The first tag](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L1228-L1235) must be public to supply the primary tag.
- Ghost [parses booleans](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/api/middleware/parse-query-booleans.ts) before [filtering includes](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/api-framework/src/validators/input/all.ts#L74-L96) and [normalizing fields](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/api-framework/src/utils/options.ts). Empty and false includes reach [model validation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/base/plugins/sanitize.js#L180-L190).
- The [Worker parser](../../apps/worker/src/posts/listing.ts) handles the page options. The [page serializer](../../apps/worker/src/posts/public.ts) uses the [post relation projection](../../apps/worker/src/posts/content.ts) on rows already restricted to anonymous access by [D1](../../packages/database/src/index.ts). The [cache variant](../../apps/worker/src/posts/content-api.ts) changed for pages only.

## Reproduction

Use the [workspace](../../docs/workspace.md) and [reference](../../docs/reference.md) prerequisites. Leave `PARITY_TARGET` unset. The [shared test](../../packages/parity/test/page-relations.test.ts) uses disposable sites, an Owner, an invited Author, a captured invitation and a separate anonymous request context. Leave ports 2686 and 2687 free for Ghost and its mail capture. Each site supplies its own key, IDs and origin.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/page-relations.test.ts --mode changed --testTimeout=240000
  PARITY_WORKER=$target pnpm parity test/page-relations.test.ts --testTimeout=240000
  PARITY_WORKER=$target pnpm parity test/page-uuid.test.ts test/pages-api.test.ts test/pages-source.test.ts test/content-client.test.ts test/listing-options.test.ts test/content-protocol.test.ts test/tags-api.test.ts test/authors-api.test.ts --testTimeout=240000
done
node migration/audit/content.mjs
node --test migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

Expect each changed run to fail two assertions. It removes the tags array from a copy of an ID response and inserts an authors array into a copy of a slug response. The normal run restores both comparisons.

## Expected and observed

The initial single-author test passed on Ghost and failed 49 assertions on [the old Worker](https://github.com/lukonik/ghostflare/commit/bef70262146ecc66acb1900f6f34ca5f43eb23b8). Both original queries differed on public and members-only pages, including repeat reads. The ID response omitted tags. The slug response included the full author list.

| Selection with tags and authors included | Browse | ID | Slug |
| --- | --- | --- | --- |
| Default fields | Ordered lists and links | Same | Same |
| UUID and requested primaries | Ordered lists and primaries without links | Empty arrays and null primaries | Both lists and primaries absent |
| Explicit ID and requested primaries | Ordered lists and primaries without links | Same | Same, plus the lookup slug |
| URL and requested primaries | Ordered lists and links | Also retains the ID | Also retains the slug |

The final [paired comparison](../../packages/parity/test/page-relations.test.ts) passed 62 page requests per site. Both targets caught exactly the missing tags and added authors in changed mode and passed after restoration.

- Each of the four repeated ID and slug requests hit the local Worker cache. Changing the page to members-only removed the public body. Neither the restricted text nor staff email addresses and private profile fields appeared in the tested responses. After withdrawal the same ID and slug requests returned 404 and filtered browse returned an empty list.
- Selecting `primary_tag` or `primary_author` without requesting its relation omitted that field. With the relation loaded, an untagged page and a page starting with an internal tag both had a null primary tag. Selecting the URL gave the internal tag a link to `/404/`. Both sites preserved the byline and tag order from Admin.
- Uppercase scalar includes, repeated names and bracketed names selected both relations. An unknown name and a name with leading whitespace after a comma were ignored. Object or boolean includes, invalid field objects and nested field arrays returned 400 with matching contexts. A false field selector used the default fields. Selecting relation names as columns returned 400 and `SQLITE_ERROR` on all three routes. Subsequent reads and edits retained the expected records.

## Review and limits

Independent review identified a missing boolean error and insufficient coverage of author order and default browse. The expanded comparison uses two authors with the invited writer first, ordered public and internal tags, an untagged page and a page whose first tag is internal. It also checks an explicit URL in browse. Review found no change to the public profile allowlist, anonymous body selection or publication checks.

A separate local probe compared 13 field choices and nine include forms on three routes for a tagged members-only page. It found 98 ID differences and 69 slug differences in 351 requests. The 117 browse controls agreed. After correction all 351 matched on status, projected keys, saved ID and UUID presence, ordered slugs, nested field names and links, error text and absence of protected text. Another 108 requests for include variations and 75 for input types matched on relation shape, identifiers and error responses. The probe examined relation keys only on default responses. The committed test retains representative cases.

Other G12c schemas, full default response shapes, custom routing, hosted caches and distributed invalidation remain open. This check grants no exception and makes no release decision.

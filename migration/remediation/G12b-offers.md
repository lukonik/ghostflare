# G12b · Content API offer lookup

23 December 2026 · [#58](https://github.com/lukonik/ghostflare/issues/58) · [G12a and G12b](../audit/follow-ups.md#g12--api-and-routing) · [Gap history](../gaps.md#g12)

[Story 22](../../docs/specs/ghostflare-migration.md#integrations-and-maintenance) and [ADR 0004](../../docs/adr/0004-preserve-ghost-behavior.md) require a keyed client to read an offer by ID. The [Portal client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L116) requests one offer. [Portal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/app.jsx#L1273) separately decides whether to show a signup dialog. A successful lookup alone grants no discount or membership.

## Source and fixture

- The [router](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/api/endpoints/content/routes.js#L42) authenticates the request. The [endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/offers-public.js) passes the ID to [getOffer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/offers/application/offers-api.js). The [repository](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/offers/offer-bookshelf-repository.js) loads the related product without filtering on active status. It treats [invalid offers](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/offers/domain/models/offer.js#L288) as missing.
- [OfferMapper.toDTO](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/offers/application/offer-mapper.ts) supplies the discount terms. The [Content output mapper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/offers.js) includes both offer and tier names. It excludes codes, provider IDs, redemption statistics and timestamps.
- Following the [upstream test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/content/offers.test.js), a [shared fixture](../../packages/parity/offer-fixture.ts) seeds a synthetic paid tier and signup offer on disposable Ghost SQLite and local D1. Both HTTP clients use the key issued by their own publication. No payment provider is involved.
- [Migration 0028](../../packages/database/migrations/0028_content_offers.sql) adds an empty table. The [D1 reader](../../packages/database/src/offers.ts) joins the tier and projects the public fields in one read. Offer edits do not advance the publication revision. The [Worker](../../apps/worker/src/posts/content-api.ts) therefore checks D1 before comparing the response validator.

## Expected and observed

| Comparison | Ghost 6.85.0 | Local Worker |
| --- | --- | --- |
| [Keyed GET](../../packages/parity/test/content-offers.test.ts) before and after seeding the same ID | Typed 404, then 200 with one annual 12% offer and the tier ID and name | [4156ca6](https://github.com/lukonik/ghostflare/commit/4156ca60753362a46a7f7042207f7648151a0062) still returned 404 after seeding. The corrected response matches all 14 fields with no extra data |
| Query overrides | The path selects the record. Requested private fields and unsupported browse options leave the result unchanged | Same, including repeated fields |
| Fixed, trial and retention offers | The monthly fixed offer returns 250, USD and three months. The trial returns 14 with no currency. Retention returns a perpetual percentage discount and a null tier | Same. Blank display text becomes an empty string and only the fixed offer reports a currency restriction |
| [Protocol](../../packages/parity/test/content-protocol.test.ts) | GET and bodyless HEAD return 200 with matching validators and lengths, wildcard origin and public zero max age. Preflight returns 204 and echoes the requested headers. Slashless requests redirect with the query intact | Same. Current validators give 304 for GET and HEAD. Explicit no-cache gives 200 |
| Denials and invalid data | Missing, unknown and repeated keys give 403, 401 and 400. Invalid ID gives 422. An absent record and a signup offer without a tier give 404 | Same typed errors. Missing credentials take precedence over redirection |
| Read after changes with the previous validator | Renaming the tier returns its new name. Archiving the offer returns its changed title and archived status. Deletion gives 404 | Same fresh responses and changed validators. Both differences are visible without clearing caches |

## Review and limits

The [D1 tests](../../packages/database/test/offers.test.ts) cover invalid combinations, length and amount boundaries, a renamed archived tier and rollback after a failed tier assignment. Independent review matched 57 additional requests per site across 32 rows, including a hidden archived tier, both cadences, four durations, invalid combinations, encoded IDs and cookie-bearing requests. Generated error IDs varied. An additional 16 paired reads matched after normalizing the site-generated tier and error IDs.

On each site the comparison detected a private code injected into a copy of the response. The [audit](../audit/content.mjs) rejected a simulated 404 for the populated offer and retained its original absent-offer check. All 25 restored observations agree. Together with [#53](G12a.md), [#54](G12b.md), [#55](G12b-newsletters.md) and [#56](G12b-recommendations.md), the checks cover the keyed G12a and G12b proposals across all 20 Content routes.

These results cover Portal's HTTP request and a stored offer. Admin creation and management, checkout and retention redemption remain under [G09b](../audit/follow-ups.md#g09--billing-subscriptions-and-webhooks) and [G16e](../audit/follow-ups.md#g16--account-and-subscription-screens). Portal presentation, valid member tokens, hosted D1 and distributed caching were not tested. No new exception.

## Reproduce

Use the [workspace](../../docs/workspace.md) and [reference](../../docs/reference.md) prerequisites with PARITY_TARGET unset. Expect each changed run to fail on the specified alteration. Run without the changed option to restore the comparison.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/content-offers.test.ts --mode changed --testTimeout=180000
  PARITY_WORKER=$target pnpm parity test/content-offers.test.ts test/content-protocol.test.ts --testTimeout=240000
  PARITY_WORKER=$target pnpm parity test/content-client.test.ts test/content-newsletters.test.ts test/content-recommendations.test.ts test/newsletter-limit.test.ts test/content-search-index.test.ts test/search-index-limit.test.ts test/listing-options.test.ts --testTimeout=240000
done
pnpm --filter @ghostflare/database test test/offers.test.ts test/tiers.test.ts --maxWorkers=1
node migration/audit/content.mjs --changed-offer
node migration/audit/content.mjs
node --test migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

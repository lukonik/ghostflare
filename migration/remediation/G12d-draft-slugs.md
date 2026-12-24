# G12d · Repeated draft titles

25 December 2026 · [#102](https://github.com/lukonik/ghostflare/issues/102) · [Original 33rd post failure](G03e-video-visibility.md#repeated-draft-titles) · [Comparison](../../packages/parity/test/draft-slugs.test.ts)

## Decision and source

An author must be able to save distinct drafts with the same title. An integration must receive the saved slug and be able to publish at that URL. This part of [G12d](../audit/follow-ups.md#g12--api-and-routing) is required by [stories 7, 9 and 23](../../docs/specs/ghostflare-migration.md#user-stories), [ADR 0004](../../docs/adr/0004-preserve-ghost-behavior.md) and [ADR 0006](../../docs/adr/0006-start-with-drizzle-and-d1.md). The prerequisites were #8, #20, #21, #40 and #41.

Ghost 6.85.0 routes [posts](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/posts.js#L166-L234) and [pages](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/pages.js#L106-L173) through the same [Post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L965-L1008). For new drafts and slug-only changes, the [generator](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/base/plugins/generate-slug.js#L28-L72) considers all statuses and tries the base, then suffixes from 2 in ascending order. A changed slug goes through this search without a model ID exemption. The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/legacy/models/model-posts.test.js#L1022-L1155) cover twelve repeated titles and an explicit collision.

## Expected and observed

On [fa670cd](https://github.com/lukonik/ghostflare/blob/fa670cd4ba3bcbb772ffa19f9947a69b3aac3237/apps/worker/src/posts/admin.ts#L454-L467), both collections returned 201 for the first 32 drafts. Both refused number 33 with 422 instead of assigning `boarding-time-33`. Independently, the Admin client’s explicit request for the occupied base returned the existing `-2` instead of `-3`. All three checks passed first on Ghost and failed on that Worker.

The following results agreed on Ghost and the corrected Worker. The owner repeated the sequence on fresh publications with the two collections reversed. Each of the first 35 drafts had the title **Boarding time**, no explicit slug and a distinct paragraph.

| Action | Result |
| --- | --- |
| Create 34 drafts and then one in the other collection | 35 distinct IDs and 35 responses with 201. The first slug was `boarding-time`, followed by `-2` through `-35`. Fresh ID reads verified all 34 original slugs, titles, draft states and exact Lexical documents. |
| Send back the second slug, then request the occupied base | Both writes returned 200. The unchanged value stayed at `-2`. The explicit change received `-36`. The next draft reused `-2`. |
| Move number 9 to `later-boarding` and request the base on number 35 | The second collection filled `-9`. An edit using its older revision returned 409 with `UPDATE_COLLISION`. A fresh read retained the winner’s revision, slug and body. The next draft filled `-35`. |
| Change title punctuation, then explicitly change the slug spelling | The title-only edit kept `flight-times`. The slug-only edit to `Flight times!` received `flight-times-2`. Removing 37 from the literal title **Boarding time 37** kept `boarding-time-37`. |
| Use the unmodified Admin client with a 180-character base | Two posts received the base and `-2`. Requesting the base again on the second post assigned `-3`. Publication and a fresh client read preserved that suffix and the full published URL. |

The first stale-write fixture edited within the same second and Ghost returned the same revision time. Waiting across the revision boundary made the stale request meaningful. The checks on both targets detected deliberate substitutions of the 32nd slug for the 33rd in each collection and of the previous integration slug for the published one. These changes affected only copies of results.

## Database cost

The [repository](../../packages/database/src/index.ts) checks the consecutive occupied candidates in one recursive statement. A title change can reuse its record’s current slug. [Admin](../../apps/worker/src/posts/admin.ts) preserves an unchanged slug verbatim, so a later save cannot truncate the assigned suffix. The first free candidate ends the search. The [unique constraint](../../packages/database/migrations/0011_scheduling.sql) still rejects a conflicting write between lookup and commit. The [D1 tests](../../packages/database/test/pages.test.ts) cover shared slugs, failed inserts and edits, a 1,000-entry run, a numeric base, a missing tenth entry and similar but distinct strings.

For a separate local Miniflare measurement, seed 11,035 draft rows in a migrated publication. Use three separate bases occupied through 32, 1,000 and 10,000, plus another base with only the base, `-2` and `-999` occupied. Run the statement in `availableSlug` with each base and null for the reusable slug. Check `meta.rows_read` and `meta.rows_written` with `.all()` and inspect `EXPLAIN QUERY PLAN` with the same bindings. Both lookups searched the covering slug index. Each call returned one count and wrote zero rows.

| Consecutive candidates occupied | Selected slug | Local rows read |
| ---: | --- | ---: |
| 0 | base | 1 |
| 2 | base-3 | 5 |
| 32 | base-33 | 65 |
| 1,000 | base-1001 | 2,001 |
| 10,000 | base-10001 | 20,001 |

The number of D1 calls stays constant. Local reads grow with the occupied run. Hosted costs and simultaneous HTTP creates were not measured.

## Review and limits

Independent code review identified two cases where the first fix changed a page’s URL during a title edit. The punctuation and literal number controls above cover both. Review verified the revised query against 49,152 SQLite cases across eight bases, 512 occupancy patterns and twelve reuse choices. No new exception was approved.

An independent visual reviewer compared seven [standalone page pairs](../../packages/parity/test/pages.test.ts). Both viewport sizes showed the same title, paragraph and image in the editor and on the public page. Minor typography and spacing differences remain. Ghost’s draft list had an ordering control absent on the Worker. Navigation differed on desktop and mobile. The Worker’s desktop publication dialog lacked the excerpt, byline, site, sharing controls and Copy link. The list behind it was still loading. These remain [G15](../gaps.md#g15) observations. No mobile confirmation or focus comparison was made.

### Title-only page edits

A separate owner probe created a draft titled **Old pages free**, then sent a Pages PUT with only `title: "pages free"` and the current `updated_at`. Ghost kept `old-pages-free`. The Worker changed it to `pages-free`. With **pages occupied** already reserved, the same rename from **Old pages occupied** left Ghost at `old-pages-occupied` and moved the Worker to `pages-occupied-2`. All returned 200. The equivalent Posts edits kept their old slugs on both sites.

Keep this G12d difference open. Compare the direct API with the [editor’s title handling](../../apps/worker/src/admin/editor/content.ts) and the [pinned slug machine](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/engine/slug-machine.ts) before moving automatic slug generation. Mixed title and slug edits on live or scheduled records, general normalization, slug suggestions, copy and bulk actions remain unverified here.

## Verification

Both targets passed 23 shared cases in 17 files after restoration. The related controls covered Admin clients, permissions, draft editing, stale revisions, large writes, tag assignments, page publication and withdrawal, scheduling, webhooks and API credentials. All 25 content audit observations agreed, including the two draft creates and privacy readback.

The reference pin, reference smoke and shutdown, frozen install, build, typecheck, lint, formatting, 179 D1 tests, 123 Worker tests and 164 migration checks passed. Vite warned about large chunks. Inventory and manifest regeneration agreed. The release audit retained 95 proposals, 37 original scenarios, 359 original operations and 66 original comparison files. The [remediation index](../audit/remediation.mjs) adds four operations and one comparison file for #102.

## Reproduce

Use the [pinned reference](../../docs/reference.md) and the [isolated comparison setup](../../packages/parity/README.md#compare-duplicate-draft-slugs). Expect three deliberate failures per target only in changed mode.

```sh
node reference/checkout.mjs
pnpm install --frozen-lockfile
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/draft-slugs.test.ts --testTimeout=420000 --mode changed --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/draft-slugs.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/admin-client.test.ts test/admin-client-errors.test.ts test/admin-client-input.test.ts test/unchanged-draft.test.ts test/pages-api.test.ts test/pages-source.test.ts test/pages.test.ts test/draft.test.ts test/editorial-permissions.test.ts test/tags-api.test.ts test/editor-race.test.ts test/stale-relations.test.ts test/large-draft.test.ts test/scheduling-api.test.ts test/publication-webhooks.test.ts test/admin-tokens.test.ts --testTimeout=420000 --reporter=verbose
done
pnpm typecheck
pnpm lint
pnpm format:check
pnpm --filter @ghostflare/database test --maxWorkers=1
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1
node migration/audit/content.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs --write
node migration/manifest/generate.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

# G12d · Renaming a draft

25 December 2026 · [#103](https://github.com/lukonik/ghostflare/issues/103) · [Original observation](G12d-draft-slugs.md#title-only-page-edits) · [API comparison](../../packages/parity/test/title-only-drafts.test.ts) · [Editor comparison](../../packages/parity/test/editor-draft-slugs.test.ts)

## Decision and source

A client can change a draft title without choosing a new address. An editor can choose a new address and must keep the author’s custom choice. Both behaviors are required by [stories 7, 9, 11, 15 and 23](../../docs/specs/ghostflare-migration.md#user-stories), [ADR 0004](../../docs/adr/0004-preserve-ghost-behavior.md) and [ADR 0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md). The prerequisites were #8, #11, #20, #21, #40, #41 and #102.

- Ghost 6.85.0 uses one [Post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L965-L1008) for both collections. On the tested title changes, generating the previous title again counts the original record as occupied. The comparison with the saved slug fails, so the model retains the incoming slug or the existing one when omitted.
- The [editor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/engine/slug-machine.ts#L351-L414) infers whether the address is custom when the draft loads. A generated suffix during that session leaves the slug derived. The [tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/engine/slug-machine.test.ts#L481-L520) cover failure, retry and empty results. The [save engine](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/engine/save-engine.ts#L695-L726) can retry the same title on a subsequent draft save.
- The [client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/api/slugs.ts#L20-L33) uses the post type even for pages. The [endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/slugs.js) checks all statuses with the optional current ID. The [upstream comparisons](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/slugs.test.js#L14-L57) distinguish no ID, the same ID and another ID. The [integration allowlist](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/api/endpoints/admin/middleware.js#L95-L144) excludes suggestions.

## Direct API results

On [2536149](https://github.com/lukonik/ghostflare/commit/253614979619b18e9024cb0f8a9e267d8f0234d1) the owner changed **Old pages free** to **pages free** and **Old pages occupied** to **pages occupied**. Both requests included the current revision and omitted the slug. The Worker returned 200 but assigned `pages-free` and `pages-occupied-2`. The unchanged Admin client also moved `old-pages-client` to `pages-client`. All three original URLs returned 404 through Source and the keyed Content API after publication. Ghost retained all three. The custom page address and the four corresponding post controls agreed.

The [Admin handler](../../apps/worker/src/posts/admin.ts) now keeps the existing address on omission. All eight edits on each site retained the original slugs. The owner checked a free and an occupied destination. The integration edited a derived and a custom address. Each superseded request returned 409 with `UPDATE_COLLISION`. A fresh ID read verified the title, address, Lexical body and winning revision. Status-only publication preserved all eight URLs. The reader received 200 without a redirect and saw the expected paragraph. The keyed slug reads identified the same records. Both reserved drafts remained unchanged.

Staff suggestions initially returned 404 on the Worker. On both corrected runs, the owner received the first free suffix with no ID or another ID and the base with the owning ID. Responses were private. A signed-out reader received 403. The [credential comparison](../../packages/parity/test/admin-tokens.test.ts) verified the Author’s own address and a 403 for the integration. Suggestions reserve nothing. The shared index still guards the write.

## Editor results

Ghost submitted `page-harbor` when renaming the page to **page Harbor**. The original Worker omitted the field and generated it on the server. The [editor](../../apps/worker/src/admin/editor/content.ts) now asks for the address before sending the PUT. The [draft save](../../apps/worker/src/admin/editor/use-draft.ts) keeps the opening record separate from the latest successful revision.

| Scenario, repeated for posts and pages | Ghost and corrected Worker |
| --- | --- |
| Free title | The editor submitted the new base. Reload and publication retained it. |
| Occupied title | The editor submitted the second suffix candidate, `-2`. A second rename to Crossing North used its free base. Changing back reused `-2`. After reload, the editor treated the suffixed address as custom and retained it across two more renames. The original occupant remained a draft. |
| Custom address | Changing the title to match the address, then to Station in the same editor, kept the timetable address on both PUTs. |
| Failed suggestion | A controlled 500 retained the original address. Adding a second paragraph after restoring the endpoint retried the same title and selected the Terminal address. A rename to Terminal North succeeded. A blank page suggestion and a numeric post suggestion then preserved that latest address when returning to Terminal. |

Each of the eight drafts was reopened and published from Admin. An anonymous visit verified the returned URL, title, paragraph and the second paragraph in the two recovery cases. The two sites detected deliberate changes to the reopened page and post addresses and to the editor’s submitted page suffix. The substitutions affected copies of results only.

## Review and limits

Independent review found that inferring slug ownership after each save would freeze a suffixed URL or lose a custom choice. The first fix sent `page-crossing-2` for Crossing North. Review also identified malformed responses and a missing retry. A separate body-only probe on both resources kept the old address on the Worker after recovery while Ghost retried. The extended comparison passed after both corrections. The reviewer checked the final code and all eight manifest operations. In-memory SQLite matched an independent first-free search in 49,152 cases and a 10,000-record run with six reuse choices. The query plan used the covering slug index and primary-key lookups without scanning posts. The [D1 tests](../../packages/database/test/pages.test.ts) also distinguish a record ID from a slug with the same text.

An independent reviewer checked 16 pairs at 1280 × 720, including the recovered paragraphs. Draft and public titles and text agreed. Ghost alone showed feature image controls above all eight draft titles. Public pages differed slightly in header alignment. Below all four articles Ghost showed related reading and the Worker showed discussion. The reference thumbnail was broken. Recheck with matching seed content and discussion settings under [G05f](../gaps.md#g05). Keep the image controls under [G04e](../gaps.md#g04) and [G15g](../gaps.md#g15). These captures do not establish focus, mobile behavior or the contents of the PUT.

The [route census](../audit/routes.mjs) now identifies 95 Admin candidates. Both suggestion patterns cover the post type only. Tag and user suggestions, general normalization, manual URL controls, mixed scheduled and live edits, simultaneous writes, hosted D1 costs, and other G12d operations remain open. No exception was approved.

## Verification

Both sites passed 26 shared cases in 19 files across runs. One Ghost publication click was intercepted by the editor after extra title edits. Reopening the saved draft before publication restored the same workflow across all cases. A simultaneous fixture used the duplicate test’s mailbox port. The new owner fixture moved to ports 31063–31064 and all three duplicate controls passed on rerun. All 25 content observations agreed, including both draft creations and the privacy readback.

The pin, reference smoke and shutdown, frozen install, build, typecheck, lint, formatting, 179 D1 tests, 123 Worker tests, 167 migration checks, inventory, manifest regeneration and release audit passed. Vite warned about large chunks. The original audit retains 37 scenarios, 359 operations and 66 files. Remediation now adds 460 operations and 68 files.

## Reproduce

Follow the [reference setup](../../docs/reference.md) and [fixture instructions](../../packages/parity/README.md#compare-draft-title-edits). Run from the repository root. Expect three failures per target in changed mode only.

```sh
node reference/checkout.mjs
pnpm install --frozen-lockfile
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/title-only-drafts.test.ts test/editor-draft-slugs.test.ts --mode changed --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/title-only-drafts.test.ts test/editor-draft-slugs.test.ts test/draft-slugs.test.ts test/admin-client.test.ts test/admin-client-errors.test.ts test/admin-client-input.test.ts test/unchanged-draft.test.ts test/pages-api.test.ts test/pages-source.test.ts test/pages.test.ts test/draft.test.ts test/editorial-permissions.test.ts test/tags-api.test.ts test/editor-race.test.ts test/stale-relations.test.ts test/large-draft.test.ts test/scheduling-api.test.ts test/publication-webhooks.test.ts test/admin-tokens.test.ts --testTimeout=420000 --reporter=verbose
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

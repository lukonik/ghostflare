# G01b · Saving an unchanged draft

24 December 2026 · [#73](https://github.com/lukonik/ghostflare/issues/73) · [Original finding](G03b-code-cards.md#unchanged-current-revisions) · [Earlier G01b comparisons](G01b.md) · [G01](../gaps.md#g01)

A second writer should still be able to use the revision they read when the first writer simply repeated the saved body. [Stories 7, 9 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0006](../../docs/adr/0006-start-with-drizzle-and-d1.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) require durable edits and compatible Admin responses. The prerequisites are #8, #20, #35, #41, #42, #50, #71 and #72.

## Source and decision

Ghost 6.85.0 [converts a supplied Mobiledoc to Lexical](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L771-L854) before [onUpdating](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/base/plugins/events.js#L205-L230) restores the previous timestamp when only that field changed. The [model test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/legacy/models/model-posts.test.js#L1850) covers a retry from an older copy. The [post](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/posts.test.ts#L544) and [page](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/pages.test.js#L111) API checks cover conflicts. The new comparison starts with a current copy and waits past the creation second so Ghost’s whole-second timestamps cannot hide an edit.

Ghost still [invalidates the four preview variants](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/posts/posts-service.js#L813-L838). [Change detection](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L1242-L1256) and [recovery history](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/lib/post-revisions.ts#L113-L152) answer different questions. An unchanged save can back up a prior edit that is missing from the last snapshot without emitting a new edit event.

The [Worker](../../apps/worker/src/posts/admin.ts) checks permission, schema, newsletter options and converted input. It compares exact serialized Lexical before expanding caption links. An unchanged draft with supported matching scalar fields goes through [confirmDraftSave](../../packages/database/src/post-revisions.ts). D1 rechecks the saved type, ID, status and version. For posts it can copy the stored document directly into recovery history in that same batch. An [actual edit](../../packages/database/src/index.ts) advances past any newer snapshot. [Newsletter creation](../../packages/database/src/newsletters.ts) uses the committed timestamp within the publication batch.

## Expected and observed

On [a4c6a81](https://github.com/lukonik/ghostflare/commit/a4c6a81) all eight unchanged first saves moved the Worker timestamp. A separate run reached the next integration rename and returned an unexpected collision. The first real edit webhook also reported the spurious intermediate timestamp as the previous value. Ghost kept the original timestamp in all three comparisons.

| Operation | Ghost 6.85.0 with SQLite | Corrected Worker with local D1 |
| --- | --- | --- |
| [Owner repeats the current body](../../packages/parity/test/unchanged-draft.test.ts) on posts and pages, using direct Lexical or Mobiledoc with an absolute site URL or document-relative `abc/` | Eight 200s with the original revision. Saved Lexical, null Mobiledoc, caption HTML and draft status agree on fresh reads | Same |
| Repeat with the original root-relative `/abc/` | Four 200s with newer revisions. The saved caption contains the absolute link, so the input differs | Same. All 12 first responses list the base UUID preview and anonymous, free and paid variants |
| Repeat the title, status and body, then supply `save_revision=false` and an empty option separately | All eight unchanged drafts retain the original version on all three writes | Same after review |
| Integration reads before the Owner saves, retries the unchanged body and renames with its original copy | Eight retries keep the revision. All eight renames succeed with newer revisions | Same |
| Stale title, then malformed Lexical at the current revision | 409 with `UPDATE_COLLISION`, the title field and both revisions, then 422 for Lexical. The winner survives both reads on all 12 drafts | Same |
| [Unrelated Author](../../packages/parity/test/stale-relations.test.ts) repeats the Owner’s body at the current revision | 403 without preview invalidation or a change on readback | Same |
| [Local receiver](../../packages/parity/test/publication-webhooks.test.ts) observes an unchanged paragraph draft followed by a rename | No delivery for the repeat. One `post.edited` for the rename with the original timestamp and only the initial snapshot | Same |
| Move the initial snapshot back eleven minutes, abort the next background insert, then remove the trigger and retry | 500 leaves the renamed draft and timestamp intact. A 200 retry preserves that timestamp. No extra edit event. The next rename reports the initial and one background snapshot with the preceding title | Same |

## Review and limits

Independent review prompted the page integration comparison, a final page version check and false and empty revision options. Ghost [parses literal booleans](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/api/middleware/parse-query-booleans.ts#L14-L24). The intermediate Worker treated any occurrence of the option as an explicit revision request. The false option moved the timestamp and broke the subsequent read. The corrected handler uses the same parsing rule as forced rendering.

The [D1 tests](../../packages/database/test/posts.test.ts) cover changed and deleted pages, simultaneous backups, a competing edit, rollback, missing history, attribution, large compressed and older plain documents and publication in the same millisecond as a backup. At exactly ten minutes an intermediate calculation counted a synthetic millisecond and saved too early. The interval now uses elapsed time. The ordering adjustment applies separately to stored timestamps. The page race is checked at the repository boundary. A delayed request body was not simulated over HTTP.

This comparison covers repeated body saves with the tested fields. Full Admin records and relations, explicit revision requests, page recovery history, root-relative edit webhook payloads and the [Featured history difference](../gaps.md#g09) remain separate. The [G01b safeguards, telemetry and hosted concurrency](G01b.md#review-and-limits) remain open. No new exception or release decision.

## Reproduce

Use the [pinned reference](../../docs/reference.md) and [workspace](../../docs/workspace.md). Leave PARITY_TARGET unset. Run the comparisons sequentially because the Ghost scheduling and webhook fixtures both use port 2393. Changed mode should fail eight revision assertions, one event count and one history comparison. Repeat without that mode for restored results.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/unchanged-draft.test.ts test/publication-webhooks.test.ts -t 'Repeating the saved draft|An unchanged draft' --testTimeout=420000 --mode changed --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/unchanged-draft.test.ts test/publication-webhooks.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/editor-race.test.ts test/stale-relations.test.ts test/newsletter-rollback.test.ts test/large-draft.test.ts test/admin-client-errors.test.ts test/admin-client.test.ts test/admin-client-input.test.ts test/draft.test.ts test/pages-api.test.ts test/pages.test.ts test/tags-api.test.ts test/authors-api.test.ts test/scheduling-api.test.ts test/newsletter-delivery.test.ts test/stored-rendering.test.ts test/mobiledoc.test.ts test/mobiledoc-cards.test.ts --testTimeout=420000 --reporter=verbose
done
pnpm --filter @ghostflare/database exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
node migration/audit/content.mjs
node migration/manifest/generate.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

## Verification

Both publications caught all ten deliberate differences and passed both restored comparisons. Twenty prior shared cases passed on each target. One additional Worker newsletter recovery check passed. The Ghost scheduling fixture initially failed to bind port 2393 while the webhook comparison was running. It passed unchanged in isolation.

The first full D1 run included the ten-minute boundary failure and seven failures in tier and newsletter fixtures that stopped at migration 0022. Current post edits need the history table from 0024. The [test setup](../../packages/database/test/d1.ts) now applies the existing upgrades through 0024 and retains the original upgrade checks. All 172 D1 and 66 Worker tests passed on the final run.

The pinned reference and smoke check, frozen offline install, build, typecheck, lint, formatting, inventory, manifest regeneration and verification, 84 migration tests and the release index passed. Vite retained its chunk-size warning. All 25 content observations agreed. The original index still covers 37 scenarios, 359 operations and 66 files. Remediation now covers 141 additional operations and 42 files.

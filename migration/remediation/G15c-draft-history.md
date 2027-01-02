# Earlier draft preview

2 January 2027 · [#360](https://github.com/lukonik/ghostflare/issues/360) · [G15c](../gaps.md#g15) · Requires #11, #30 and #41

**Both publications stored two versions of the draft. Only Ghost exposed them in the Admin read and editor.** Selecting the older version on Ghost left the newer save current.

The [pinned acceptance test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-settings-post-history.acceptance.test.tsx) exercises the history panel. [Revision entries](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/settings/post-history.ts) order the list for the [modal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/settings/post-history-modal.tsx). The [Admin contract](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/schemas/api-contracts/admin/posts.ts) projects revisions and optional authors. Compare the [Worker read](../../apps/worker/src/posts/admin.ts), [revision storage](../../packages/database/src/post-revisions.ts) and [settings](../../apps/worker/src/admin/editor/post-settings.tsx).

The [later Admin read](G15c-draft-revision-read.md) now supplies both snapshots on the Worker. The missing editor control remains open. The results below describe the earlier comparison.

## Results

The [paired test](../../packages/parity/test/draft-history-preview.test.ts) created a private Lexical draft A, aged only the first snapshot timestamp by 11 minutes to cross the [snapshot interval](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/lib/post-revisions.ts) and saved B using A’s current revision. No history row was inserted by the fixture. Independent SQLite and D1 checks found A then B with both original titles, bodies and draft states before and after the visit.

| Observation | Ghost | Worker |
| --- | --- | --- |
| Owner GET with `include=post_revisions,post_revisions.author` | Two snapshots in ascending order with the Owner as author | Relation and count absent |
| Open B and inspect Post settings | Post history below the fold | No Post history row |
| Open history and select A | B marked Latest first, then A selected with A’s title and body. Current GET still B | Modal, order, selection and preview unreachable |
| Close without Restore, reload | Escape closed the modal. Editor still showed B | No modal to close. Editor still showed B |

Both sites made zero post writes during the visit. The current timestamp and returned record stayed unchanged. Guest requests returned 403 on the Admin read and 404 on the public slug, without either draft’s title or body.

## Reproduce

Use the [local harness](../../packages/parity/README.md) and fresh disposable publications. Leave `PARITY_TARGET` unset. Run on Ghost 6.85.0 with `PARITY_WORKER` unset first, then on the local Worker after `pnpm build` with `PARITY_WORKER=1`. Reserve ports 28460 and 2733. Keep captures private.

~~~sh
pnpm parity test/draft-history-preview.test.ts --mode strict
pnpm parity test/draft-history-preview.test.ts --mode changed-preview
pnpm parity test/draft-history-preview.test.ts --mode changed-revision
pnpm parity test/draft-history-preview.test.ts
pnpm parity test/unchanged-draft.test.ts test/title-only-drafts.test.ts
~~~

Strict mode tests relation presence, count and the settings row independently. The first mutation substitutes B’s body in the earlier preview or adds one to the absent control count. The other substitutes A’s timestamp after the visit.

Ghost passed strict mode. The Worker differed on all three checks. Both sites caught the two mutations independently and passed the restored comparison, the [unchanged draft check](G01b-unchanged-drafts.md) and both title-only edits.

## Review and limits

Independent review checked both stored versions independently of the API, the two different presentation orders, guest denials and the absence of a post write while previewing.

Independent visual review at 1280 × 720 found B on both current and reloaded editors with small alignment and weight differences. Ghost settings showed URL, date, excerpt and feature controls, then Post history above Code injection after scrolling. The Worker showed tags, access and authors and ended there. The two panels cannot reach the same scroll offset. The Ghost-only preview showed A selected and B labeled Latest. The captures alone cannot establish focus or keyboard behavior. Restoration, retention, recovery and concurrent saves remain open.

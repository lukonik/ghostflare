# G15e · Refused draft subject saves

27 December 2026 · [#123](https://github.com/lukonik/ghostflare/issues/123) · [Browser comparison](../../packages/parity/test/newsletter-editor-refusals.test.ts) · [Remaining work](../gaps.md#g15)

**A validation error allows a correction. A stale or deleted draft stops further subject writes.** In the [previous build](https://github.com/lukonik/ghostflare/commit/d3d1e7412162c4f591ffbe5fc4bfce869b060422), the Worker showed a generic collision warning and the [save path](G15e-subject.md#review-and-limits) allowed another attempt. The corrected editor keeps the refused text available and explains when to reload or copy it.

## Paired results

The [fixture](../../packages/parity/newsletter-editor-helpers.ts) created a disposable publication per width with two newsletters, one free member subscribed only to the second, and three public-visibility drafts. The Owner opened Email with the Desktop preview device in Chrome at 1280 × 800 and 390 × 844. Every case began with the title in the field and Test available. Counts below refer to browser PUTs and exclude the competing Admin request.

| Owner action | Ghost 6.85.0 on MySQL 8.4.13 | Worker on local D1 |
| --- | --- | --- |
| Press Enter on a short subject, with the first outbound value extended to 301 characters in Playwright | 422 identifying `email_subject`, its schema and instance paths and the 300 character limit. The original input stayed visible, marked invalid, with the validation reason and Test disabled | Same |
| Edit the refused subject and press Enter | The edit cleared the error. Test was disabled after the edit and enabled after the second PUT succeeded. A fresh read returned the correction | Same |
| Send one test to a synthetic nonmember | One preview POST and one local acceptance with `[TEST] Updated crossing times`, the paragraph in HTML and plaintext and no tracking requested | Same |
| While the first browser PUT waits, advance the revision and save a different title and subject through Admin | 409 with `UPDATE_COLLISION`, both timestamps and `title` as the changed field. Reload advice beside the retained input. Test disabled | Same |
| Delete another draft by ID during the same wait | DELETE returned 204. PUT returned 404 with the edit message and post-not-found context. Copy advice beside the retained input. Test disabled | Same |
| Enter a second subject after either 409 or 404 | Second value retained, error and invalid state persisted, Test disabled. Still one PUT per draft | Same |
| Clear the field and press Enter again | Original title restored. Error and invalid state persisted. No more PUTs. Test stayed disabled for the conflict and became available on the deleted draft | Same |

No test was requested on the deleted post. Both systems kept the newer title, subject, revision and original Lexical on the competing draft. The deleted ID still returned 404. Both web and keyed slugs returned 404 without the saved subject, title or body. The member, subscriptions and active counts stayed unchanged. Each draft had zero editions. No subscriber submission or pending provider attempt appeared.

## Sources and implementation

- [Ghost’s failed saves](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-header.acceptance.test.tsx#L856-L910) use controlled responses. The browser comparison holds the actual PUT, then changes only the wire value for validation or lets a second request win for collision and deletion. The [post schema](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/admin-api-schema/src/schemas/posts.json#L120-L123) maps to [Worker validation](../../apps/worker/src/posts/post-validation.ts). [Post edits](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/posts.js#L195-L243) map to the [Admin route](../../apps/worker/src/posts/admin.ts). Previously the Worker returned a generic validation message and described the missing post as a failed read.
- [Ghost’s editor session](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/session/editor-session.ts#L704-L756) includes the title on draft updates. The [Worker client](../../apps/worker/src/admin/editor/content.ts) includes the saved title after slug selection and omits the unchanged body. In an early fixture Ghost also reported `lexical` as changed because Koenig reordered the JSON keys. The final collision fixture starts with Koenig’s key order. The assertion requires exactly `title` and checks the saved document separately.
- The [subject input](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/email-subject.tsx), [error mapping](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/session/error-mapping.ts), [messages](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/completion-message.ts) and [save engine](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/engine/save-engine.ts#L950-L986) guide the [Worker save queue](../../apps/worker/src/admin/editor/use-draft.ts). [Ghost counts conflicts as unsaved](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/session/editor-session.ts#L979-L989). The [editor](../../apps/worker/src/admin/editor/index.tsx) uses this distinction for Test after clearing.
- The [manifest](../manifest.json) tracks five Admin operations, one post schema operation and one core API operation for G15e. Stories 6, 7, 10 and 13 and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0011](../../docs/adr/0011-port-admin-to-tanstack-start.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) apply.

## Reproduce

Use the [workspace and reference checks](G15h-scheduled.md#reproduce) and [focused commands](../../packages/parity/README.md#check-refused-draft-subject-saves). Run these adjacent comparisons from the repository root.

```powershell
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-editor-subject.test.ts test/newsletter-editor-test.test.ts test/newsletter-test-send.test.ts test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-cards.test.ts test/newsletter-directory.test.ts test/editorial-permissions.test.ts test/draft.test.ts test/admin-editor.test.ts test/editor-draft-slugs.test.ts test/stored-rendering-editor.test.ts test/admin-client-errors.test.ts test/editor-race.test.ts --reporter=verbose
    }
} finally { Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue }
```

At both widths on each target, increasing the observed deletion count from one to two failed the intended assertion. All restored cases passed. Including the 14 adjacent files, 19 shared cases passed per site and one additional Worker directory case passed. All 25 content observations agreed. The pin, reference startup, smoke and shutdown, frozen install, build, typecheck, lint, formatting, 188 database tests, 127 Worker tests and 202 migration checks passed. Vite warned about large chunks. The inventory covered 10,202 paths in 69 groups. Regeneration preserved the manifest. Release coverage retained 37 historical scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 592 operations and 82 files.

## Review and limits

Independent code review caught an early return before a cleared field reverted to its title. Moving the guard after normalization and testing another Enter on both drafts cleared the finding. The test waits 500 ms after each additional Enter, as in the pinned case, and checks counts again after fresh reads.

Independent visual review compared 16 pairs under the ignored `packages/parity/test-results/newsletter-editor-refusals/` directory. See `{ghost,worker}-{collision,collision-edited,collision-cleared,deleted,deleted-edited,deleted-cleared,validation,corrected}-{1280,390}.png`. Input text, borders, alerts and Test appearance agreed. The browser tests verified availability. Share and audience controls, sender width, vertical spacing, Comment and footer branding differ. The captures do not establish focus parity or matching audience options.

An initial competing edit before typing triggered [Ghost’s lease check](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/lease/use-edit-lease.ts#L226-L238) and closed Preview. The paired test changes the server copy after the browser starts saving. Keep earlier lock transitions under [G14](../gaps.md#g14). [Explicit conflict retry](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/engine/README.md#L104), reload and copy actions, session expiry, stored histories and Test submissions after deletion remain open. The Worker blocks even explicit saves on this refused draft until reload.

### Subject-only edits

In a separate local Admin probe, create two drafts and keep their original timestamps. Advance Ghost’s controlled clock three seconds before each competing edit. On the Worker, wait past the creation second. On the first draft change only `email_subject`. On the second change only the title. PUT a different subject alone against each original timestamp. Ghost kept the first timestamp unchanged and advanced the second, then accepted both subject writes with 200. The Worker advanced both and refused both older writes with 409. Repeating the old title alongside the subject on the second draft caused a 409 on both. The [G01b decision](G01b.md#review-and-limits) on stale metadata and lost updates remains open.

Only synthetic local resources were used. No exception, real mail, payment, deployment, tag or release. [#45](https://github.com/lukonik/ghostflare/issues/45) stays open.

# G15d · Starting a discussion on Source

27 December 2026 · [#131](https://github.com/lukonik/ghostflare/issues/131) · [Shared comparison](../../packages/parity/test/first-comment.test.ts) · [G15](../gaps.md#g15)

**A named subscriber can now start a discussion with the same button and keyboard behavior as Ghost in Chrome.** Both sites saved six first comments across six fresh public articles and refused two whitespace-only button submissions. After a refusal the Worker allows a correction and Ghost stays busy. [That difference](#whitespace-refusal) keeps #131 open.

## Subscriber comparison

The Owner enabled comments for All members on isolated publications. One free subscriber signed in through a local mailbox. Chrome loaded the pinned Comments UI 1.6.0 bundle on Ghost 6.85.0 with SQLite. The Worker served its own discussion from the built app with local D1. The browser blocked other external resources. Each site issued its own post and reader identifiers.

The [#130 review](G05f-read-more.md#review-and-limits) found an active **Post comment** button on the Worker. The new check failed on that state before the change. The measurements below are from the corrected Worker and Ghost at 1280 × 800 and 390 × 844.

| Action | Observed on both sites |
| --- | --- |
| Open a fresh article | The green 32px avatar reads HR. The field says Start the conversation. The controls show 0 comments and the submit button is disabled. |
| Compare widths | The desktop button says Add comment. The phone button says Comment. The field is 120px tall and begins 66px or 63px from the discussion top. Total discussion height is 246px or 243px respectively. |
| Press **c** or click the initials | The editor receives focus. Harbor Reader and Add your expertise appear. Escape blurs an empty editor and hides the details. |
| Type three spaces, select all and delete | Spaces enable the button. Clearing disables it and restores the prompt. No request is sent. |
| Type text and press Escape | Focus leaves the editor. The text, header and enabled button remain. Clearing the text restores the empty state. |
| Hold the outgoing request | A spinner appears, the editor becomes read-only and the submit button remains visibly enabled. Release the request to the local publication. |
| Submit a sentence by button | One POST returns 201. The saved paragraph contains just the sentence. |
| Submit the sentence with Ctrl+Enter | One POST returns 201. The paragraph ends with a hard break. |
| Press Ctrl+Enter on an empty editor | One POST returns 201. The hard break alone is stored as `<p><br /></p>`. The comment looks empty. |
| After each success and reload | The subscriber sees one comment, the same author and one saved record with the same ID and HTML. The editor is empty and unfocused, shows Join the discussion and has a disabled button. |

Each width used a fresh article for each successful action. The first article at each width also exercised the refusal below before reloading. Each site received eight POSTs in total. The test verifies raw request HTML, saved responses and fresh reads. It holds each request only to inspect the pending form. It does not test concurrent clicks.

## Whitespace refusal

Clicking the button after typing three spaces posts `<p>   </p>`. The [Ghost model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js) and the Worker’s [comment parser](../../apps/worker/src/comments/content.ts) remove that paragraph. Both endpoints return 422 and a fresh read finds no comment. The hard break from the keyboard shortcut survives this check.

- **Ghost baseline failure.** The [comments client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts) throws on a refused write. [dispatchAction](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L120-L139) logs the failure without settling the caller’s promise. The spinner remained visible, the editor read-only and the three spaces intact. Forwarding the local response through Playwright reproduced this state. An exploratory attempt to read the browser’s refused response body timed out. The comparison uses the status, original request, controls and a separate read.
- **Worker.** The subscriber sees “The body of a comment cannot be empty”. The spinner clears. The text remains editable. The test reloads both sites before the next action. It does not establish an in-place retry.
- **Decision required.** Keep the error and editable draft or reproduce Ghost’s locked form after the refusal. The first option lets the reader correct a rejected comment without reloading but differs from the pin. Matching the pin would strand the reader in a pending state after a completed request. No exception is approved. Recheck this case and the next successful submission after a maintainer decision.

## Sources and review

[Stories 15 and 21](../../docs/specs/ghostflare-migration.md#user-stories), ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) and the [Batch 85 handoff](https://github.com/lukonik/ghostflare/blob/f5581ac/migration/sessions/phase-8.5.md#resume) define the scope. Verified #31, #32, #36 and #130 before assignment.

- Pinned [MainForm](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/main-form.tsx), [FormWrapper and FormEditor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/form.tsx), [Avatar](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/avatar.tsx) and [editor extensions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/editor.ts) govern focus, header visibility, initials, shortcuts and submission. See the [main form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/main-form.test.ts), [editor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/editor.test.ts) and [submission](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/comment-submission.test.ts) tests.
- [Source rendering](../../apps/worker/src/source/index.ts) passes the eligible member’s name and expertise to the [escaped template](../../apps/worker/src/source/post.liquid). [The composer](../../apps/worker/src/source/comments.js) and its [styles](../../apps/worker/src/source/comments.css) keep the main field separate from reply and edit forms. The [template tests](../../apps/worker/test/source-signup-access.test.ts) check escaping, omission and the complete previous template set. A modified upload remains ineligible for that upgrade.
- Independent code review caught the missing avatar click. Visual review found the editor four pixels too high. New assertions failed on both differences before correction. Both passed on recheck. Independent review also requested explicit checks of the separate refusal states. The visual reviewer inspected 23 of the original 38 pairs and rechecked eight of the final 40 pairs, including the new portrait captures at both widths. The corrected empty and filled fields align. Some focus captures differ in whole-page scroll position. Focus checks use the editor’s own document.
- Ghost offers a profile popup. The Worker displays the expertise label as text. Ghost uses an ellipsis menu on the saved comment, where the Worker exposes Edit and Delete. The gap above the first saved comment differs. The Worker’s social links appeared about 48 pixels lower on desktop with no related posts. Keep these differences, guest prompts, rich formatting, unnamed readers, image avatars, assistive technology, draft interaction and notification behavior open. No new exception or change to access rules.

## Reproduce

Follow the [reference](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [first comment instructions](../../packages/parity/README.md#compare-the-first-comment). The first comparison after an exploratory timeout found its disposable port still occupied. Removing that probe’s own Compose project freed it. Both sites caught the deliberately inverted disabled state and passed after restoration. Run the adjacent comparisons from the repository root with `PARITY_TARGET` unset.

```powershell
try {
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/source-read-more.test.ts test/comment-access.test.ts test/comment-post.test.ts test/comments-api.test.ts test/comments-browser.test.ts test/related-posts.test.ts test/tier-access.test.ts test/preview-readers.test.ts test/restricted.test.ts test/member-preferences.test.ts test/source-api.test.ts test/themes.test.ts test/source-settings.test.ts test/source-design.test.ts test/member-portal.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
pnpm --filter @ghostflare/database test --maxWorkers=1
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --reporter=verbose
node migration/audit/content.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs --write
node migration/manifest/generate.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

Each site passed 17 adjacent cases and the focused comparison. The Worker passed three additional cases covering stale Portal controls, a long newsletter directory and Source design. The #130 comparison retained the 48px and 120px surrounding gaps. Guest signup, paid and suspended reader restrictions, related locks and excerpts, and moderation passed their existing checks. All 25 content observations agreed.

The pin, smoke test, frozen installation, build, typecheck, lint, formatting, 188 database tests and 130 Worker tests passed. Vite warned about large chunks. The [warm-cache preview procedure](G05f-read-more.md#worker-preview-startup) passed at the default timeout in the full suite. The first typecheck caught an unavailable promise helper and an overly broad element type. The first Worker suite expected a named quote entity where Liquid emits a numeric one. Correcting the expectation retained the escaping check.

Inventory covered 10,202 paths in 69 groups. Regeneration retained earlier work. The audit test initially treated the plus sign in Ctrl+Enter as a regular expression operator. Matching operation names literally restored all 216 migration checks. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 622 operations and 88 comparison files, including four operations and one file here. [#45](https://github.com/lukonik/ghostflare/issues/45) remains open.

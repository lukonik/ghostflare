# G15d · Editing a saved Source comment

27 December 2026 · [#134](https://github.com/lukonik/ghostflare/issues/134) · [Shared comparison](../../packages/parity/test/edit-comment.test.ts) · [G15](../gaps.md#g15)

**A subscriber can correct a question without losing the reply.** With the button, the new paragraph ends in the last typed character. In Chrome, Ctrl+Enter adds a line break before saving. Both subscribers see **(edited)** beside the question alone.

## Reference and fixture

The [Batch 88 handoff](https://github.com/lukonik/ghostflare/blob/61388f1/migration/sessions/phase-8.5.md#resume), [G15d](../audit/follow-ups.md#g15--admin-and-discussion-surfaces), [stories 15 and 21](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) define this comparison. Verified #31, #32, #36 and #133 before assignment. [#131](G15d-first-comment.md#whitespace-refusal) still needs a maintainer decision.

Ghost 6.85.0 ran with SQLite and bundled Source on loopback. The Worker ran from its production build with local D1. The two [Comments UI 1.6.0 builds](G15d-saved-comment.md#two-client-builds) on Ghost have different author menus. Both include Edit and passed the same checks. Chrome loaded the package or the build from the verified Git objects locally. The Worker ran its own [discussion code](../../apps/worker/src/source/comments.js) and [styles](../../apps/worker/src/source/comments.css).

For each width the Owner published a fresh public post with **All members** selected. Two named free subscribers signed in through the local mailbox in separate browser contexts. The first posted a question via the member API. The second posted a single reply. A guest read the discussion and tried to edit the question. All data was synthetic.

## Paired results

On [61388f1](https://github.com/lukonik/ghostflare/commit/61388f1) the Worker displayed a separate Edit comment label and **Save changes**. The button stayed enabled after clearing. The keyboard submission lacked the break and both edits lacked the edited indicator. The original Worker retained the reply. The automated comparison stopped at the label mismatch. Separate probes observed the later states.

| Action | Ghost and the revised Worker at 1280 × 800 and 390 × 844 |
| --- | --- |
| Open Edit | The question became an editable field under its byline. The author could type at the end immediately. The reply stayed visible. Save and Cancel were enabled. |
| Append, select all and clear | Typing appended to the question. Clearing it revealed Edit this comment and disabled Save. Cancel stayed available. Hover darkened Cancel and brightened the enabled Save button. |
| Escape, then reopen and cancel a replacement | Both actions returned focus to the document body and restored the original text. Neither sent a write. The public read showed the same question and reply IDs and HTML, both published with no edit timestamp. |
| Choose Save | Replacing first with early sent one PUT and received 200. The returned and stored HTML was `<p>Is the early ferry running on Sunday?</p>`. |
| Press Ctrl+Enter | The next edit sent one PUT containing `<p>Will the ferry leave at eight?<br></p>`. The 200 response and public read contained `<p>Will the ferry leave at eight?<br /></p>`. |
| Pause each plain PUT before delivery | The editor became read-only and Save showed a spinner. Both buttons stayed enabled. The comparison released the real request and waited for completion. |
| Refuse an edit after each save | Four guest requests returned 401 and four requests by the other subscriber returned 403 per run. Fresh public reads showed the same author name, ID and saved HTML and a non-null edit timestamp on the question. The same reply kept its author, parent, HTML and null edit timestamp. |
| Reload as each subscriber | Each saw two comments, the latest question, the original reply and a single edited label on the question. |

On opening, the editor measured 120px high on both sites. Relative to the question row its left and top offsets were 44px and 29.25px on desktop, 40px and 27.875px on the phone. Save measured 40px high with an 8px or 4px inset respectively. The buttons were 16px apart.

See the pinned [author test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L838), [EditForm](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/edit-form.tsx), [FormEditor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/form.tsx), [editComment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L845) and [EditedInfo](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L346). The upstream test uses two mocked replies. Here one real reply exercises the browser and both storage implementations.

## Review and limits

Independent code review identified a regression when Ctrl+Enter added a line break to unchanged text containing a link. The first implementation flattened the paragraph and dropped the destination. The new check reproduced that loss. The correction appends the break to the existing paragraph. After the two plain saves at each width, the test seeds a labeled link, submits without retyping and verifies the saved link, trailing break, reply and second subscriber’s view.

The first link probe measured the caret within the last text node. A range across the whole field showed all 22 characters before the caret. In a second probe Ghost moved `href` after `target` and `rel` when serializing the anchor. The regression fixture starts with those attributes in Ghost editor order and compares the entire stored string. Other attribute orders and edits within rich text remain open. Review also found the hover differences and disabled Cancel during a pending write. The corrected controls passed the additional checks and independent reinspection. Canceling and reopening during a pending write, parallel edits and recovery from a failed edit were not exercised.

Independent visual review compared 14 pairs and then four new pending pairs. Four earlier states were rechecked. The editor, reply, actions, spinner and edited label agreed. The reviewer found a separate difference at both widths. With two comments the Worker places the first row about 32px closer to the composer. Its **Sort by** control leaves more space around Best and the chevron. Centering the discussion therefore shows different amounts of the surrounding article. Keep [sorting and spacing](../gaps.md#g15) open. Other menus, reply editing, delete confirmation, assistive technology, profile details, the [phone menu and permalink scroll](G15d-saved-comment.md#review-and-limits), moderation and notifications remain separate. No exception was approved.

## Reproduce

Follow the [reference smoke check](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [edit comparison](../../packages/parity/README.md#compare-edits-to-a-saved-comment). The frozen install of the exported Ghost client passed. Its first build tried to repeat installation and could not find a preinstall script outside the export. Skipping the redundant dependency check after the frozen install produced the identical bundle. The client build warned about package manager settings, the i18next-parser engine and Vite’s future native config loader.

Inverting the observed disabled state after clearing failed on the pinned client and the Worker. Both restored runs passed. Use the same local setup for the adjacent checks.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/saved-comment.test.ts test/discussion-prompts.test.ts test/source-read-more.test.ts test/comment-access.test.ts test/comment-post.test.ts test/comments-api.test.ts test/comments-browser.test.ts test/first-comment.test.ts test/related-posts.test.ts test/tier-access.test.ts test/preview-readers.test.ts test/restricted.test.ts test/member-preferences.test.ts test/source-api.test.ts test/themes.test.ts test/source-settings.test.ts test/source-design.test.ts test/member-portal.test.ts test/subscription-readers.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
pnpm --filter @ghostflare/database test --maxWorkers=1
node migration/audit/content.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs --write
node migration/manifest/generate.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

The pin, reference startup, smoke and shutdown, frozen workspace install, Worker build, typecheck, lint, formatting, 188 database tests and 25 content observations passed. Vite warned about large chunks. The inventory covered 10,202 paths across 69 groups with no omissions or duplicates. Two regenerations left the manifest identical. All 219 migration checks passed. The historical audit retains 37 scenarios, 359 operations, 66 test files and 95 proposals. Remediation adds 635 operations and 91 files, including four operations and one comparison here. [#45](https://github.com/lukonik/ghostflare/issues/45) remains open.

Both sites passed the same 22 adjacent cases. The Worker also passed the stale Portal control, large newsletter directory and Source design cases. Independent evidence review checked the comparison, scope and inventory and confirmed that the earlier manifest entries are intact.

## Worker preview

The [unconfigured preview test](../../apps/worker/test/worker.test.ts) covers Vite startup, two HTTP reads and shutdown under one five-second limit. The homepage returned 200 and Admin setup returned 503. Both routes bypass the discussion client. An isolated diagnostic passed in 4.154 seconds. In the serial suite the same check timed out at 5.006 seconds and the other 129 passed. The isolated retry timed out at 5.010 seconds.

Under [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md#escalation-and-handoff) the complex migrator reproduced both responses in 5.702 seconds with a diagnostic allowance. The default run on the same cache exceeded five seconds. The architect reproduced the timeout. A separate timing probe measured 3.665 seconds to start preview, 5.154 seconds through the homepage read and 5.231 seconds through shutdown. These times vary.

All 130 Worker tests passed in a diagnostic serial run with a 20-second allowance. Preview took 4.935 seconds. Two more default serial runs and a run with the threads pool timed out on preview alone. With the same warmed cache as the diagnostic suite and `CI=true`, the isolated retry timed out, then **all 130 tests passed in the full serial run at the default timeout**. Preview took 4.989 seconds. That leaves little margin. The run does not establish that CI mode fixes startup timing. No assertion or project timeout changed.

Use a fresh PowerShell session for the [warm cache procedure](G05f-read-more.md#worker-preview-startup). Keep the same cache between the diagnostic and the default run.

```powershell
$env:CLOUDFLARE_CF_FETCH_ENABLED = "false"
$env:WRANGLER_SEND_METRICS = "false"
$env:npm_config_offline = "true"
$env:NODE_COMPILE_CACHE = Join-Path $env:TEMP ("ghostflare-" + [guid]::NewGuid())
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --testTimeout=20000 --reporter=verbose
$env:CI = "true"
pnpm --filter @ghostflare/worker exec vitest run test/worker.test.ts --maxWorkers=1 --reporter=verbose
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --reporter=verbose
```

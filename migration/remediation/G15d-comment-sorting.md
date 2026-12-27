# G15d · Sorting a Source discussion

27 December 2026 · [#135](https://github.com/lukonik/ghostflare/issues/135) · [Shared comparison](../../packages/parity/test/comment-sorting.test.ts) · [G15](../gaps.md#g15)

**A reply to the only question makes the sorting menu appear.** Sorting moves the whole conversation. An unsent reply follows its question and an unsent top-level comment stays in the main editor. Reloading the article clears both drafts and restores **Best**.

## Comparison

The [Batch 89 handoff](https://github.com/lukonik/ghostflare/blob/7eea917/migration/sessions/phase-8.5.md#resume), [G15d](../audit/follow-ups.md#g15--admin-and-discussion-surfaces), [stories 15 and 21](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) define this comparison. Verified #31, #32, #36 and #134 before assignment. [#131](G15d-first-comment.md#whitespace-refusal) still needs a decision.

Each local publication ran bundled or ported Source with **All members** selected. Ghost 6.85.0 used SQLite. Both [Comments UI 1.6.0 builds](G15d-saved-comment.md#two-client-builds) ran locally on Ghost. The build from the pin matched the previous batch’s bundle byte for byte. The production Worker build used local D1 and its own [controls](../../apps/worker/src/source/comments.js) and [styles](../../apps/worker/src/source/comments.css). Chrome used 1280 × 800 and 390 × 844 viewports. The Owner published a fresh article for each width. Two named free subscribers signed in through the loopback mailbox.

At [7eea917](https://github.com/lukonik/ghostflare/commit/7eea917) the Worker showed a native selector labeled **Sort by** without the colon. Its width was 75px and its height was 23px at both widths. The gap from the composer field to the first row measured 65px. The previous Worker already returned the three expected orders and retained both drafts. The new comparison stopped at the incorrect label. Separate probes measured the dimensions and checked the later states.

| Action | Ghost and revised Worker at both widths |
| --- | --- |
| Read a single question | One comment, no sorting control and 36px from the bottom of the composer field to the first row. |
| Add another subscriber’s reply and reload | Two comments and **Sort by: Best**. The 97px gap comprised 48px above the button, a 21px button and 28px below it. |
| Inspect the control | The Best button measured 43px wide on this host. The comparison measures the 6px gap after the label and 8px before the 8px chevron independently of the system font. |
| Open with Space | Focus stayed on the trigger. The menu measured 144 × 107px and started 16px left of the trigger and 6px below it. Clicking the count or the article closed it. |
| Pick Newest by pointer | One list GET requested page 1 and limit 20. The selected label changed while the previous list remained visible at half opacity. The comparison paused the outgoing request and then released it. The list returned to full opacity and focus returned to the document body. |
| Type two drafts, then select Oldest by keyboard, Best by pointer and Newest by keyboard | Enter opened the menu. Tab visited the choices in order until the selected item. Enter selected it. Each selection followed the same loading sequence. The saved reply and unsent reply followed the first question. The main editor retained its text. The four selections made no extra count requests and sent no writes. |
| Reload | The list requested Best. All three questions, the reply and the count of four remained. The main field was empty and the reply editor closed. |

The author posted three questions at distinct times. The first asked about Sunday service and received the saved reply. The second asked where to board and received a like. The newest asked about a bike and received a dislike. The second subscriber cast both votes. For each choice, the comparison checked the response IDs, the reply’s ID, parent and HTML, and the text in display order.

| Label | Decoded order parameter | Question order |
| --- | --- | --- |
| Best | `count__net_score desc, created_at desc` | Boarding, Sunday, bike |
| Newest | `created_at desc` | Bike, boarding, Sunday |
| Oldest | `created_at asc` | Sunday, boarding, bike |

The existing [member API](../../apps/worker/src/comments/index.ts) and [D1 query](../../packages/database/src/comments.ts) already supported these orders. See the pinned [sorting tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L590), [Content](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/content.tsx#L137), [SortingForm](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/sorting-form.tsx), [initial load](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L224), [setOrder](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L72) and [browse](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts#L162). The upstream tests use mocked lists. This comparison sorts records saved through each publication’s member API.

## Review and limits

The first Ghost probe for the label expected a standalone text node. The visible label includes the selected button, so the check now matches the complete line. Subtracting 32px from a copied gap failed on Ghost and the Worker with 65px against 97px. Restored runs passed.

Independent code review found two issues. The initial implementation fetched the count on every sort, producing seven count requests instead of three before the last reload. It also let an earlier failed request restore **Newest** after selecting **Oldest** twice. Both new checks failed before correction. Sorting now reuses the displayed count. Only the latest request can restore a previous label. The Worker-only regression check returns 503 for the first of two Oldest requests and lets the second reach the publication. It verifies the final label, order, reply and drafts. Independent reinspection cleared both fixes. The failure sequence establishes Worker recovery only.

Independent visual review covered all 34 pairs and rechecked eight after the open trigger outline and menu shadow were corrected. The open menu and keyboard option focus matched at both widths. The Worker keeps a visible keyboard outline on the closed trigger. The [reply editor](../gaps.md#g15) still differs. Ghost showed a portrait, name and inset field with **Reply** on mobile. The Worker showed a separate label, textarea and **Add reply** beneath it. This changed the centered views and clipped parts of the longer discussions. Browser checks verified the order and text beyond the screenshot edges.

Pagination, pinned questions, ties, other readers changing the list during sorting, Ghost failure recovery, rich drafts, assistive technology and discussion notifications remain open. The [phone menu and permalink scroll](G15d-saved-comment.md#review-and-limits), editing during a pending save and moderation need separate comparisons. No exception was approved.

## Reproduce

Follow the [reference startup, smoke and shutdown](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [sorting comparison](../../packages/parity/README.md#compare-discussion-sorting). The focused comparison runs both local Ghost builds. For the adjacent checks below, use the packaged client and separate disposable publications. The Worker ran the same files in groups of four, six and ten.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/saved-comment.test.ts test/source-read-more.test.ts test/member-portal.test.ts test/subscription-readers.test.ts --reporter=verbose
    pnpm parity test/tier-access.test.ts test/preview-readers.test.ts test/discussion-prompts.test.ts test/restricted.test.ts test/first-comment.test.ts test/comments-browser.test.ts --reporter=verbose
    pnpm parity test/edit-comment.test.ts test/comment-access.test.ts test/comment-post.test.ts test/comments-api.test.ts test/related-posts.test.ts test/member-preferences.test.ts test/source-api.test.ts test/themes.test.ts test/source-settings.test.ts test/source-design.test.ts --reporter=verbose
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

For the unconfigured Worker use a fresh PowerShell session and the [warm cache procedure](G15d-edit-comment.md#worker-preview). A diagnostic run used a longer timeout. The final serial run used the default timeout with the same cache.

```powershell
$env:CLOUDFLARE_CF_FETCH_ENABLED = "false"
$env:WRANGLER_SEND_METRICS = "false"
$env:npm_config_offline = "true"
$env:NODE_COMPILE_CACHE = Join-Path $env:TEMP ("ghostflare-" + [guid]::NewGuid())
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --reporter=verbose --testTimeout=20000
$env:CI = "true"
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --reporter=verbose
```

The pin, reference smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. Vite warned about large chunks. All 188 database tests and 130 Worker tests passed. Preview took 3.329 seconds in the default run. Both sites passed 23 shared adjacent cases. The Worker also passed the stale Portal control, large newsletter directory and Source design cases. All 25 content observations agreed.

All 220 migration checks passed. Inventory accounted for 10,202 paths across 69 groups with no omissions or duplicates. Repeat generation preserved the manifest. Removing just the #135 additions from a copy yielded the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 test files and 95 proposals. Remediation adds 640 operations and 92 files, including five operations and one comparison for this issue. [#45](https://github.com/lukonik/ghostflare/issues/45) remains open.

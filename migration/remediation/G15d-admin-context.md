# Following reply context in Admin Comments

[Phase 8.5 · #181](https://github.com/lukonik/ghostflare/issues/181) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 21 and 23 · Requires #30, #31, #32, #36, #133, #137, #143, #176, #178, #179 and #180.

**The link above a reply opens the message it answers.** For the owner reading “Thank you.” this opens the linked answer. Following the link above that answer from the main list opens the original question.

## Paired results

[Batch 135](https://github.com/lukonik/ghostflare/blob/e04f51f1c037ce75110eb5d0429385dd02c0df82/migration/sessions/phase-8.5.md#resume) assigned [these two entry points](G15d-admin-thread.md#reply-context-in-the-main-list). The [Chrome comparison](../../packages/parity/test/admin-context.test.ts) used a new public Source article per width, 1280 × 800 and 390 × 844. Both subscribers used plain article URLs with **All members** enabled and mail captured locally. The [fixture](../../packages/parity/discussion-fixture.ts) gave Ferry Passenger the question and final response, and Harbor Reader the linked answer. Ferry Passenger reported the answer once.

Ghost 6.85.0 with SQLite ran first with packaged Comments UI 1.6.0 and again with a client built from the pin. The reader bundles differed. Both runs used the same Admin build. The Worker ran with local D1. All three agreed on these results.

| From the main list | Above the reported answer | Above “Thank you.” |
| --- | --- | --- |
| Text after **Replied to** | Which pier? | Check the route first and the route again. |
| Visible text | Full question at both widths | Through “and…” on desktop and “the route…” on the phone, with the full text in the link |
| Shift+Tab from **Hide** | First the link to `/updates/`, then `/maps/`, then the question | The answer snippet immediately |
| Click or press Enter | `#/comments?thread=is%3A{question-id}` | `#/comments?thread=is%3A{answer-id}` |
| Selected message | Question without a parent link | Answer with “Which pier?” as its parent link |
| Single immediate reply | The answer with a report flag of one | “Thank you.” without another context link |
| Report on the answer | One as a listed reply | Zero as the selected message |

The context line measured 244 × 19.5 pixels on desktop and 314 × 19.5 on the phone. Both links darkened on hover and had a visible keyboard outline. Both names were readable in full. The answer retained two separate underlined links to `/maps/` and `/updates/`. The right panel showed **Thread**, the article title and “The morning ferry leaves at seven.” Each opening focused **Close**. Choosing Close after pointer entry and pressing Back after keyboard entry each returned to `/ghost/#/comments` with focus on the document body. The main list kept the red flag.

## Requests and retained state

The [shared thread fixture](../../packages/parity/admin-thread-fixture.ts) builds expected results from each publication’s own IDs, article URL, timestamps and member records. The initial flat list used descending creation order. Both clients requested member, post, reply counts, likes, dislikes, reports, parent and immediate target. The three complete rows for the article matched. **The surrounding dashboard query differs.** Ghost applies a date range and requests 100 rows. The Worker requests page one with 30 rows and no date range. Date filtering and pagination remain outside this comparison.

Each new destination made two GETs under `/ghost/api/admin/comments/`. The browser’s encoded paths and full 200 responses matched direct owner reads. Reopening each destination by keyboard made no additional Comments request.

| Request for the selected ID | Question | Answer |
| --- | --- | --- |
| Single read with the Admin includes | Two replies in total, one direct, no parent or snippet | Zero total, one direct, question as parent and snippet |
| Ascending flat list filtered by `(parent_id:ID+in_reply_to_id:null),in_reply_to_id:ID` | One answer, parent question, no explicit reply target | One response, parent question, explicit answer target and plain answer snippet |

Both pages had limit 100, total one and no next or previous page. As in [#180](G15d-admin-thread.md#staff-reads-and-retained-state), the mixed single-read includes omit the report total. The report endpoint retained the same reporter and report. The filtered queue also matched the original. No comment or member write occurred during navigation. The guest and both subscribers received 403 with `NoPermissionError` on all four staff paths. The complete guest discussion matched its original read. No public or subscriber response disclosed report counts, the report ID or subscriber addresses. Both subscribers retained the composer, actions, votes and reply controls on fresh visits.

## Changes and review

The [old list](https://github.com/lukonik/ghostflare/blob/e04f51f1c037ce75110eb5d0429385dd02c0df82/apps/worker/src/admin/comments.tsx) received both snippets but omitted their links and flattened the answer to text. The original Worker run timed out looking for the link on the answer. The [list](../../apps/worker/src/admin/comments.tsx) now shares [ReplyContext](../../apps/worker/src/admin/comment-thread.tsx) with the panel. It follows [Ghost’s choice of immediate target before parent](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comments-list.tsx#L175-L199) and [thread URL builder](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/thread-link.ts). The [existing renderer](../../apps/worker/src/admin/comment-display.tsx) reconstructs permitted article links. ReplyContext renders the snippet as plain text. The [upstream acceptance test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/comments.acceptance.test.tsx#L110-L135) covers opening the question from a first-level reply.

Independent code and visual reviews found that the first revision clipped both names. The title now yields space to the name. Repeated runs measured all three bylines after the fonts loaded. The code reviewer also identified omitted relations in the initial request. The Worker now explicitly asks for the [Admin includes](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/api/comments.ts) on the flat list and the single read. The test checks that include string. Independent visual review of 48 captures confirmed the corrected names, link truncation, keyboard outlines, panels and return to the list.

## Reproduce

Use the [reference checks](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [comparison commands](../../packages/parity/README.md#follow-reply-context-in-admin-comments). To see the missing links, bring only the new comparison and its thread fixture into a disposable export of [e04f51f](https://github.com/lukonik/ghostflare/commit/e04f51f1c037ce75110eb5d0429385dd02c0df82). The updated comparison first catches the missing includes. Inspect the three flat rows and count the links above the replies in Admin.

On both sites, swapping the selected ID with the other destination in the observed result caused **Selected question** and **Selected answer** to fail at each width. Restored runs passed. Inspect `{packaged,ghost,worker}-{list,question-hover,question-open,question-keyboard,answer-hover,answer-open,answer-keyboard,back}-{1280,390}.png` in the ignored `packages/parity/test-results/admin-context/` folder.

Run the [34 adjacent files from #180](G15d-admin-thread.md#reproduce) plus `admin-thread.test.ts` for the shared fixture. The four groups below can run separately with the pinned client available. The two comparisons sharing port 2422 run in the same serial group. Use the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and the [offline preview and serial Worker suite](G05f-read-more.md#worker-preview-startup) with `CI=true` and `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false`.

```powershell
$groups = @(
  @('deep-replies', 'pending-sort'),
  @('edit-comment', 'repeated-pagination', 'report-comment', 'suspended-report', 'reported-answer', 'report-details', 'admin-thread'),
  @('comments-api', 'comments-browser', 'discussion-prompts', 'member-portal', 'comment-access', 'comment-post', 'staff-replies', 'reply-reads', 'saved-comment', 'first-comment', 'comment-sorting', 'edit-answer'),
  @('answer-fragment', 'first-reply', 'linked-sorting', 'linked-submission', 'middle-reply', 'nested-reply', 'paged-answer', 'paged-question', 'parent-link', 'permalink-reply', 'submission-pagination', 'unavailable-comment', 'unavailable-submission', 'unloaded-fragment')
)
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    foreach ($group in $groups) {
      $files = @($group | ForEach-Object { "test/$_.test.ts" })
      pnpm parity @files --reporter=verbose
    }
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

## Verification and limits

Across 36 files, the new comparison and 85 adjacent cases passed on each publication. Eight additional Worker cases passed and were skipped on Ghost. These cover pending edits and focus, quote preservation, Portal state, long newsletter lists, repeated navigation and deletion focus. The site-specific observations on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision) still differ and require maintainer decisions.

The extracted [thread fixture](../../packages/parity/admin-thread-fixture.ts) keeps the [reply count comparison](../../packages/parity/test/admin-thread.test.ts) alongside the new check. The pinned client and Worker each caught both deliberately changed direct reply targets in the earlier comparison and passed the restored run.

The reference pin, startup, smoke and shutdown, both frozen installs, builds, typecheck, lint and formatting passed. All 25 content observations agreed. The serial suites passed all 192 database and 130 Worker tests. The unconfigured preview took 13.317 seconds with a fresh compile cache and the diagnostic allowance, 3.212 seconds alone at the default timeout and 2.943 seconds in the full suite. It served the home page with 200 and returned 503 for unconfigured Admin setup. Warnings concerned pnpm settings, a dependency’s Node range, Vite imports and chunk sizes.

Regeneration verified 10,202 paths in 69 groups with six pending decisions. All 276 migration tests passed. Independent inventory review confirmed 14 operations on 13 paths in four groups. Removing only #181 and its evidence, reviews and operations reproduced the previous manifest exactly. The historical audit still covers 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 917 operations and 118 comparison files.

Surrounding headings, analytics, row dividers, controls and navigation differ. These checks do not establish screen reader output, forced colors, older messages, long names, custom portraits, other roles, filtering, paging, slower fonts, direct entry, reactions, further moderation, deleted records or notifications. No exception was approved. [Release review](../sessions/phase-9.md) remains blocked.

## Navigating inside the panel

The [upstream thread test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/comments.acceptance.test.tsx#L80-L108) also moves between threads while the panel stays open. Reuse this discussion. Open the question from the main list. Inside the panel, follow the answer’s direct reply count to its response, then follow “Which pier?” above the selected answer back to the question. Compare both directions by pointer and keyboard. Check the selected message and immediate reply, parent and post, focus, history including Back, dismissal, request reuse and retained report, permissions and public discussion. Keep direct entry, other actions and pagination separate.

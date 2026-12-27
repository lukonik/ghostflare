# Saved votes after a discussion becomes paid-only

[Phase 8.5 · #162](https://github.com/lukonik/ghostflare/issues/162) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15, 17 and 21 · Requires #31, #32, #36, #132, #158 and #161.

**A free reader keeps a previous vote when the publication switches to paid-only comments.** On the next visit, selecting **Remove like** or **Remove dislike** opens the upgrade invitation. Neither action sends a request to the discussion API.

## Comparison

The [shared test](../../packages/parity/test/deep-replies.test.ts) uses two public Source articles. Under **All members**, two synthetic free subscribers alternate one question and six successive answers on each article. The author of reply 5 likes reply 6 on the first article and dislikes reply 6 on the second. Both POSTs return 204. The member and the Owner reread the votes before the Owner saves and rereads **Paid-members only** for comments. No payment provider is connected.

The packaged and pinned source builds of Comments UI 1.6.0 ran locally on Ghost 6.85.0 with SQLite before the built Worker on local D1. Each client ran eight visits in Chrome, with one pair of articles per background. Both widths used the same saved votes on that background.

| Step | Ghost and corrected Worker |
| --- | --- |
| Open each public article afresh and follow Read more replies | At 1280 × 800 the address points to reply 5 and replies 4–6 appear. At 390 × 844 the address points to reply 4 and replies 3–6 appear. The count is seven. |
| Inspect reply 6 | The selected thumb is filled. A like shows **Remove like**, a count of 1 and **Dislike**. A dislike shows **Like**, a count of 0 and **Remove dislike**. The selected button stays at 90% black on white or 90% white on `#121212`, including on hover. |
| Press the selected button | “Join the discussion” appears with “Become a paid member of Ferry journal to start commenting.” and **Upgrade now**. Focus stays on the chosen button. The address, discussion position, navigation links, count and answers stay in place. No editor or highlight appears. |
| Dismiss with Escape, reopen and use the close icon | Escape leaves focus on the action. The close icon returns focus to the page body. Both dismissals leave the vote selected. No discussion read or write occurs during either interaction. |
| Reload and reread | The selected button and count persist. The member still has the same identity and free status. Fresh member reads confirm all seven authors, texts, reply relationships, publication states and vote flags. Staff see exactly one like or one dislike on the final answer, with zero votes elsewhere. |

## Correction and review

Ghost [computes eligibility](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L348) independently of the prior selection. Both [vote controls](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/buttons/like-button.tsx#L30) check eligibility before choosing an action. The [upstream browser checks](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L28) cover selected icons and removing a like.

The [original Worker](https://github.com/lukonik/ghostflare/blob/cffd8e9/apps/worker/src/source/comments.js#L800) bypassed the check for removals. Before the hover checks were added, the comparison failed at the unfilled selected icon and the absent invitation. A diagnostic repeated the first activation with fresh votes for each width. All four clicks sent DELETE and received 204. Neither vote remained after reload. The [corrected handler](../../apps/worker/src/source/comments.js) checks participation before either direction. No API or storage code changed.

Independent code review found that the first [style correction](../../apps/worker/src/source/comments.css) let the dark hover rule override the selected color. A separate comparison with the pinned client reproduced opaque white on the Worker and 90% white on Ghost for both votes at both widths. The selected state now takes precedence. The shared check measures the computed color before and after hover.

Independent visual review found brighter lines between the answers on the dark Worker article. Ghost uses [neutral 700](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L583) on dark backgrounds. The Worker now uses `#404040` there and keeps `#d4d4d4` on light backgrounds.

## Reproduce

Follow the [reference setup and smoke check](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [saved vote commands](../../packages/parity/README.md#saved-votes-after-a-policy-change). Compare the four capture directories by background, vote, width and step. Each site should detect eight simulated DELETEs in changed mode. The controls alter a copy of the observations only.

To reproduce the original defect, build a separate export of cffd8e9 with only the new [deep reply test](../../packages/parity/test/deep-replies.test.ts) copied in. Run the Worker case with `-t 'Saved votes.*light'`. The final test detects the unfilled icon and stops before the click because the selected text is pink. In the disposable copy only, omit the block from `const color` through `expect(await color()).toBe(selectedColor)`. The click then times out waiting for the invitation. Both failures reproduced on that export. To inspect the removal, record the first DELETE response and check the final answer in the staff read after reload. Reseed both articles under All members before repeating at the next width.

As an additional control, leave **All members** selected, choose the previously selected action once and reload. In a disposable comparison the pinned client and corrected Worker both returned 204 to DELETE for each vote at both widths. The labels reverted to **Like** and **Dislike** and staff saw zero votes. The separate [#36 API check](../../packages/parity/test/comment-access.test.ts) still removes a vote directly after the reader loses paid article access.

Use the [29 adjacent files from #161](G15d-paid-actions.md#reproduce) in four groups with the pinned client and Worker. Keep `comments-api` and `comments-browser` in the same serial group. Use the [database, inventory, content, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [preview warmup](G05f-read-more.md#worker-preview-startup).

## Verification

The packaged client passed both saved vote cases. The pinned client and Worker each detected eight altered vote observations and the 26 previous changes to navigation, highlights and destinations. The seven restored deep reply cases passed on both sites.

Independent visual review covered 96 captures. All 32 matched pairs from the two Ghost builds were byte-identical. The chosen thumb, count, upgrade prompt, focus and dismissal agreed with the Worker. After the line color correction, the reviewer rechecked 12 pairs. These included both dark votes at both widths, the dark like invitation and dismissals and the light like selection. No material difference remained in that sample. The screenshots show settled states. The browser assertions cover hover.

The 29 adjacent files passed 54 shared cases per site across attempts. Together with the seven deep reply cases, this gives 61 shared passes per site. The Worker passed four additional cases. The [late Best response](G15d-pending-sort.md#late-page-decision) still has separate expectations.

- On Ghost, one edited answer contained both the old and new text. That file passed unchanged on retry. The phone author menu timed out twice after browser Back, before the clipboard refusal check. The unchanged `saved-comment.test.ts` passed alone. A migration review identified possible movement of the iframe during the click. The cause is unconfirmed.
- During a repeated Worker link to a pending answer, the paragraph settled 7.89px and then 12.23px from center. The unchanged `paged-answer.test.ts` case passed alone with the original 6px tolerance and single page read. The migration reviewer identified a possible interaction between the preceding smooth scroll and page arrival. The case casts no votes. These intermittent outcomes remain visible for future runs.

After the thread line correction, all seven deep reply cases and all 58 adjacent cases passed again on the final Worker build, including the repeated link. The pin, reference startup, smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. The client warned about pnpm settings, a dependency’s Node.js range and Vite imports. Vite warned about large Worker chunks. All 25 content observations agreed. All 188 database tests and 130 Worker tests passed. Unconfigured preview took 13.673 seconds in the diagnostic warmup during parallel comparisons. On the final build it took 1.679 seconds in isolation and 1.691 seconds in the serial suite at the default timeout.

All 248 migration checks passed. Inventory covered 10,202 paths in 69 groups with no omissions or duplicates. Regeneration preserved the manifest. Independent review recovered the previous manifest by removing only the six operations and associated #162 records in memory. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 784 operations and 112 files. Six classification decisions remain open.

## Limits

This comparison uses a fresh article visit after the policy change. Live changes in an open article, paid subscriber actions, [writing in a focused thread](G15d-paid-actions.md#writing-from-a-focused-thread), authentication completion, Portal layout and precise transition timing remain separate. The [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [late Best page](G15d-pending-sort.md#late-page-decision) and [release gate](../sessions/phase-9.md) remain open.

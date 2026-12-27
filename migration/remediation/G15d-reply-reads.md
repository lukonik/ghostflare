# Answering one of two questions on Source

[Phase 8.5 · #156](https://github.com/lukonik/ghostflare/issues/156) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #134, #135, #136, #138 and #153.

**Posting a reply refreshes the answers under its question.** If the author has changed the other question since the subscriber opened the article, the subscriber sees that change on reload. A guest opening the article after the reply sees the current wording and the saved answer.

## Browser comparison

The [test](../../packages/parity/test/reply-reads.test.ts) runs in Chrome on Ghost 6.85.0 with SQLite and [both local Comments UI 1.6.0 builds](G15d-saved-comment.md#two-client-builds), then on the built Worker with local D1. On each site, two free subscribers sign in using a local mailbox. The first posts two questions with distinct timestamps on a public Source article under **All members**. Both have zero votes. The second opens the article without a fragment. One run leaves both questions unchanged. In the other, the first subscriber revises the newer question through the member API while the page stays open.

| Step | Expected on Ghost and observed on the corrected Worker at 1280 × 800 and 390 × 844 |
| --- | --- |
| Open | One count and one Best page read. Two comments, newer boarding question first, older ferry question second. No highlight. |
| Choose Reply under the older question | The editor takes focus. The newer question still asks “Where do we board?” in both cases. |
| Submit | One POST includes the article ID, older question ID, published status and paragraph. The 201 reply identifies the sender and parent, omits the article ID and has no intermediate reply. One GET requests the parent’s replies with `limit=100&page=1`. The 200 response contains exactly that answer and no next page. |
| After the read | Three comments. The questions keep their order and wording. The answer appears once under the older question. Focus returns to the discussion body. Only the answer is marked, and the mark fades. |
| Choose Reply on the same question again | A visible editor takes focus with submission disabled. Cancel closes it. The discussion remains unchanged and neither action adds a comment request. |
| Reload and open a separate guest session | Each view reads the count and first Best page again. Neither highlights a message. In the edited case the newer question now asks “Where do we board on Sunday?” with **(edited)** beside the time. The control keeps its original wording. Only the subscriber has a composer. A separate guest API read confirms each question’s HTML, edit time or absence of one, and the saved reply’s identity, author, text and parent. |

The comparison uses IDs returned by each publication. It records requests under `/members/api/comments/` and normalizes trailing slashes and parameter order when comparing them. Either initial read may start first. It checks focus before centering the discussion for screenshots. The images do not measure the natural scroll destination.

## Source and correction

Ghost’s [ReplyForm](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/reply-form.tsx#L27) submits through [addReply](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L132). The [API client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts#L209) asks for replies in pages of 100. The action updates the parent’s answers, increments the displayed total and selects the new answer for scrolling. The [comment component](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L194) determines the highlight and reply form. See the [upstream reply test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L275).

The [previous Worker](https://github.com/lukonik/ghostflare/blob/133c6dd/apps/worker/src/source/comments.js#L437) made two reads after the POST, one for counts and one for the discussion. Both cases failed the request check at the first width. The edited case also showed the revised text before reload. The [correction](../../apps/worker/src/source/comments.js) reuses the [member replies route](../../apps/worker/src/comments/index.ts) and [repository ordering](../../packages/database/src/comments.ts). For a complete response containing the new answer, `showSavedReply` replaces the reply group, increments the count and uses the existing navigation and highlight rules. Other questions and the parent’s controls stay in place. No API, permission or storage rules changed.

Independent review found that the initial correction left the parent’s Reply button attached to the old group. The expanded check passed on both Ghost builds and timed out waiting for a visible editor in both cases on that first Worker build. The editor now looks up the current group when opened. An active parent draft takes the existing refresh path. The reviewer checked the correction and the new regression.

## Stale replies

The [pinned action tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/unit/actions.test.js#L77) cover a successful reply missing from a stale read. Ghost’s pinned source appends the POST result once. The Worker falls back to refreshing the discussion. This is a source finding. Compare the actual pre-submit reply list with the current list in a separate browser check, including a second answer, the next editor opening and fresh reads. Neither a stale response nor a moderation change was simulated here.

## Reproduce

Follow [reference verification, startup, smoke and shutdown](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and the [focused commands](../../packages/parity/README.md#compare-reads-after-posting-a-reply). To reproduce the original difference, export 133c6dd separately, copy only the new comparison to the same path, install the frozen workspace and build. Run the comparison with `PARITY_WORKER=1`.

For adjacent coverage, use the [discussion commands](G15d-staff-replies.md#reproduce) with [the 23 files from #153](G15d-edit-submission.md#reproduce), `test/unavailable-submission.test.ts`, `test/repeated-pagination.test.ts` and `test/pending-sort.test.ts`. Use the pinned client on Ghost. The [pending sort comparison](G15d-pending-sort.md#late-page-decision) still records an open difference. Follow the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce) and [Worker preview warmup](G05f-read-more.md#worker-preview-startup). Keep the same compile cache for the default serial suite.

## Verification

The first comparison expected the response to include the request’s article ID. Both Ghost builds omitted it. The test now checks its presence on the request and absence on the returned reply. Both clients and the corrected Worker passed the unchanged and edited cases at both widths, including reopening and cancellation.

The pinned client and Worker each detected an extra POST in a copy of the recorded sequence at all four visits. The restored runs passed. To avoid changing an active browser run’s build, the corrected Worker comparisons used a separate clean export of 133c6dd with the revised discussion script and new test. Both files matched the working tree byte for byte. The export installed offline from the frozen lockfile.

All 26 adjacent files passed on both sites. The 46 shared cases include previous edits, first and nested replies, direct links, unavailable destinations, page reads, sorting and submissions. The Worker also passed the two cases skipped on Ghost, deletion focus and a second navigation during a pending read. Including the two focused cases, the totals are 48 shared passes per site and two additional Worker passes.

Independent visual review checked the dimensions and coverage of all 48 regenerated captures and inspected seven matching sets of three plus a guest pair. These included the edited case after submission and reload at both widths. The wording, byline, placement, count, controls and guest prompt agreed where visible. Some Worker captures differed vertically by about one pixel. The earlier 12-pixel offset on the phone after posting did not recur. The cause is unconfirmed.

The pin, reference startup, smoke check and shutdown, frozen installs, builds, typecheck, lint, formatting, 25 content comparisons and 188 database tests passed. The client build warned about pnpm settings, a dependency’s Node.js range and Vite imports. The Worker build warned about large chunks. On the first build the unconfigured preview passed a diagnostic warmup in 4.750 seconds but timed out at five seconds during the serial suite. The other 129 tests passed. On the corrected build preview took 4.184 seconds in warmup and 2.927 seconds at the default timeout. All 130 Worker tests passed in the final serial run.

All 242 migration checks passed. Independent inventory review removed only the #156 assignment, five operations, evidence and review in memory and recovered the previous manifest. Repeated generation preserved the manifest. The inventory covers 10,202 paths in 69 groups with no omissions or duplicates. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 748 operations and 111 files.

The comparison leaves edits to the parent, simultaneous replies, stale results, longer lists, failed writes, moderation and notifications open. The [refusal decision](G15d-first-comment.md#whitespace-refusal), [late page decision](G15d-pending-sort.md#late-page-decision) and [release gate](../sessions/phase-9.md) remain open. No new exception.

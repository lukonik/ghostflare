# Keeping a saved reply when the list is stale

[Phase 8.5 · #157](https://github.com/lukonik/ghostflare/issues/157) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #136, #138 and #156.

**A subscriber sees their new answer once even when the reply list is one answer behind.** The Worker now does this without rereading the article’s comment count and all its questions.

## Browser comparison

The [shared test](../../packages/parity/test/reply-reads.test.ts) uses an isolated public Source article under **All members**. One free subscriber asks about the Sunday ferry, follows up about Saturday and posts a newer boarding question. A second subscriber opens the plain article URL and answers the older question. The two questions have distinct dates and no votes.

The current case lets all requests reach the publication. In the stale case Playwright reads the older question’s answers as the second subscriber before submitting, verifies the existing answer and serves that response once to the browser’s next request for the same list. The POST, reload and guest reads reach the publication. This simulates a stale response. It does not measure cache timing.

Both [local Comments UI 1.6.0 builds](G15d-saved-comment.md#two-client-builds) ran on Ghost 6.85.0 with SQLite. The corrected Worker used local D1. Each ran four visits in Chrome across 1280 × 800 and 390 × 844.

| Step | Expected on Ghost and observed on the corrected Worker |
| --- | --- |
| Open | Three comments. Best shows the boarding question first. The ferry question has one answer. No mark. |
| Reply to the ferry question | The editor takes focus. One POST sends the article and question IDs, published status and paragraph. The 201 response has the new ID and author, with no intermediate reply. |
| Read the answers | Only one GET follows, for the parent’s replies with `limit=100&page=1`. The current response contains both answers. The stale response contains only the earlier one. Both return 200 with no next page. |
| After either read | Four comments. The two answers appear once each, in order at the same level under the ferry question. Only the new answer is marked briefly. Focus returns to the discussion body. |
| Choose Reply again and cancel | A visible editor takes focus with submission disabled. Cancel closes the editor. The four messages stay in order. Neither action adds a comment request. |
| Reload and open a separate guest session | Each visit reads the count and first Best page. Both show four messages without highlights. Only the subscriber can compose. A fresh guest API read confirms both questions, the ordered reply IDs, authors, parents and text. |

The comparison uses the IDs issued by each publication, sorts query parameters and normalizes trailing slashes. The two initial GETs can start in either order. Screenshots center the discussion after checking focus and do not measure natural scroll position.

## Source

Ghost’s [reply form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/reply-form.tsx#L27) calls [addReply](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L132). After the [replies read](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts#L209), the action appends the POST result only if its ID is absent. It updates the parent’s answers, increments the discussion count and selects the new answer. The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/unit/actions.test.js#L77) exercise both branches.

The [original Worker](https://github.com/lukonik/ghostflare/blob/79946a3/apps/worker/src/source/comments.js#L460) passed the current case. At the first width the stale case showed the answer but recorded four requests. After the POST and replies GET the Worker fetched the count and first Best page again.

[showSavedReply](../../apps/worker/src/source/comments.js) now uses the returned list in order. When the complete first page omits the saved ID, it appends the published answer from the POST. It keeps the full refresh for incomplete pages, mismatched parents, a superseded group or a saved ID returned with a non-published status. The member API, storage and permission checks are unchanged.

Independent code review found no blocker. A moderation change in the interval between the POST and GET could [omit a removed answer without descendants](../../packages/database/src/comments.ts). As in Ghost, the author might then see their own answer until refresh. This comparison did not simulate moderation, other writes, longer lists or failed requests. The checks for incomplete responses received static review only.

## Thread line

Independent visual review checked 48 captures and inspected eight matched sets of three. On the first Worker correction, the line from the question stopped at the first answer. Ghost’s [comment layout](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L614) continues the line past each preceding answer and curves toward the next portrait. The [Worker styles](../../apps/worker/src/source/comments.css) now extend the connector across the earlier answer, including any children, just as they do across an open form. Review identified a risk of drawing a line in the wrong column for deeper replies that have no further indentation. These rows keep their earlier layout. The phone curves use 12 × 16 pixel radii.

The comparison samples the straight segment 24 pixels above the last portrait, directly below the center of the question’s portrait. The first phone check sampled white despite a visible line on Ghost. Rounding the portrait center to the nearest rendered column and sampling its midpoint fixed the check. Both Ghost clients returned opaque `#d4d4d4` after posting, on reload and as a guest at both widths. The build with the request correction alone returned white in both cases at the first width. The sample covers the straight segment. It does not measure the curve.

With the corrected CSS the Worker passed all 12 line checks. The independent reviewer inspected all 16 regenerated pairs from the pinned client and Worker. The two answers were connected at both widths. The curves, text, count, order, controls and saved highlight agreed in the captures. Small vertical offsets remain. The guest desktop captures clip the heading on both sites.

## Reproduce

Follow the [reference check, startup, smoke and shutdown](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [reply comparison](../../packages/parity/README.md#compare-reads-after-posting-a-reply). Use `-t "current|stale"` for #157. Omit the filter to include the [#156 controls](G15d-reply-reads.md). To see the original behavior, build a separate export of 79946a3 with the revised comparison file and run the focused Worker command there. To isolate the line, also copy the revised discussion script into that export and rebuild with the original CSS.

For adjacent checks use the [26 files from #156](G15d-reply-reads.md#reproduce) with the pinned client on Ghost and the built Worker on local D1. Keep each fixture’s ports free through shutdown. Follow the [database, inventory, content, manifest and audit checks](G15d-comment-sorting.md#reproduce) and the [preview warmup](G05f-read-more.md#worker-preview-startup).

## Verification

Adding a second POST to a copy of the recorded requests caused all four visits per target to fail on the pinned client and Worker. The restored comparisons passed. The [earlier controls](G15d-reply-reads.md) also passed with both the unchanged and edited question.

The 26 adjacent files passed 46 shared cases on each site. These cover edits, first and nested replies, direct links, unavailable destinations, sorting, pagination and submissions, including the documented [late page difference](G15d-pending-sort.md#late-page-decision). With the four reply comparisons the totals are 50 shared cases per site plus two Worker-only passes for deletion focus and repeated navigation during a pending read.

The pin, reference startup, smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. Warnings concerned pnpm settings, a client dependency’s Node.js range, Vite imports and large Worker chunks. All 25 content comparisons, 188 database tests and 130 Worker tests passed. The unconfigured preview took 2.932 seconds in warmup and 2.443 seconds in the default serial suite.

All 243 migration checks passed. Independent inventory review verified repeatable generation across 10,202 paths and 69 groups. Removing only #157’s assignment, evidence, review and five operations in memory recovered the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 753 operations and 111 files. This batch extends an existing file.

The [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [late Best page](G15d-pending-sort.md#late-page-decision) and [release gate](../sessions/phase-9.md) remain open. No new exception.

## Deeper threads

The [nested reply comparison](G15d-nested-reply.md#limits) stops at two reply levels. The [pinned thread tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/threads.test.ts#L4) exercise **Read more replies** after the fourth level on desktop and the third on mobile. Ghost’s [reply tree](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/reply-tree.tsx#L18) links to a focused view. The Worker’s [renderReplies](../../apps/worker/src/source/comments.js) recurses through every level. Compare the limits and return navigation separately on both clients. This is a source finding.

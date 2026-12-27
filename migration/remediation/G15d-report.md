# Reporting another member’s question or answer

[Phase 8.5 · #176](https://github.com/lukonik/ghostflare/issues/176) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #133, #137 and #175.

**A subscriber can now review a report, cancel it or send it from the article.** A successful report adds the selected message to the staff queue. The question, answers and links remain public. Staff moderation is a separate action.

## Paired results

[Batch 130](https://github.com/lukonik/ghostflare/blob/1c99ee77a921339a8777f6478051391f5a461281/migration/sessions/phase-8.5.md#resume) assigned the [reader reporting comparison](G15d-two-links.md#reporting-a-comment). The packaged and pinned Comments UI 1.6.0 clients ran separately on Ghost 6.85.0 with SQLite before the Worker comparison on local D1. Chrome used 1280 × 800 and 390 × 844. Both subscribers signed in through the loopback mailbox. A guest opened each article separately.

The [shared fixture](../../packages/parity/discussion-fixture.ts) creates public Source articles under **All members**. Each link in “Check the route first and the route again.” keeps its own destination, first `/maps/` and then `/updates/`. All viewers used the plain article URL.

- **Report a question.** The first subscriber posted the linked paragraph. The second answered “The Sunday crossing leaves at eight.” and reported the question.
- **Report a direct answer.** The first subscriber asked “Which pier?” The second answered with the linked paragraph. The first added “Thank you.” to that answer and then reported the answer.

| Action | Both Ghost clients and the corrected Worker |
| --- | --- |
| Visit as a guest or the author of the selected message | Guests had no ellipsis. Authors could edit or delete their own message. They could not report it from the menu. Only the packaged client omitted Copy link. |
| As the other subscriber, tab from Reply to the ellipsis and press Space | Focus stayed on the ellipsis. Tab reached **Copy link** on the pinned client and Worker, followed by **Report comment** on desktop or **Report** on the phone. The packaged client offered the report command alone. |
| Press Enter on the report command | The menu closed. The panel asked “Report this comment?” and said “Your request will be sent to the owner of this site.” The discussion document’s body held focus. The first Tab still reached a link in the thread. |
| Continue tabbing to Report and then Cancel. Press Enter | The panel closed. Focus returned to the page body. Reopening with the pointer and clicking the close icon also dismissed the panel. Neither dismissal submitted a write or changed the staff queue. |
| Reopen and confirm once | The red Report button kept focus. It showed **Sending** with a spinner before the POST, then **Sent** with a check on green. The panel closed automatically. Focus returned to the page body. No inline acknowledgment remained. |
| Check the staff queue and reload as all three viewers | Only the selected ID was added to the queue. All messages, authors, links and reply relationships remained intact. The guest and both subscribers saw two messages on the first article and three on the second. |

The desktop panel was 500 pixels wide. Report and Cancel sat side by side. On the phone the panel filled the viewport, with the two 44-pixel buttons stacked near the bottom. The [comparison](../../packages/parity/test/report-comment.test.ts) checks control positions, focus, visible labels, icons and colors.

Each of the four confirmed reports per client made one POST to `/members/api/comments/{id}/report/` with no query or body and a JSON content type. The response was 204 with zero bytes. The Worker retained its member identity header. An authenticated GET to `/ghost/api/admin/comments/` with filter `count.reports:>0` returned the target’s original HTML, published status, parent ID and one report. The phone run also checked that the earlier desktop report stayed unchanged. Guest API reads verified the IDs, unedited text, authors and nesting before opening the menu, after dismissal and after sending.

## What changed

The [previous Worker](https://github.com/lukonik/ghostflare/blob/1c99ee77a921339a8777f6478051391f5a461281/apps/worker/src/source/comments.js#L1116-L1128) offered **Report** at both widths. It immediately focused Cancel in a generic dialog, returned focus to the ellipsis and displayed “Comment reported.” inline. Its bodyless request lacked the JSON content type. The original reports still returned 204 and reached the correct queue.

Ghost’s [context menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/comment-context-menu.tsx#L66-L101) distinguishes the author from other readers. The [reader command](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/not-author-context-menu.tsx#L11-L39) opens a [confirmation panel](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/popups/report-popup.tsx#L40-L112). Its [action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L713-L717) calls the [member API](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts#L393-L408). The [upstream menu test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L99) and [existing API check](../../packages/parity/test/comments-api.test.ts#L235-L244) cover parts of this flow.

The [Worker](../../apps/worker/src/source/comments.js#L751-L819) now shares the discussion overlay with the sign-in prompt and uses separate report controls. The [styles](../../apps/worker/src/source/comments.css) adapt the menu label to the discussion column and the confirmation to the viewport. Delete retains its own dialog. Neither server permissions nor storage changed.

## Reproduce

Run the [reference checks](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [report commands](../../packages/parity/README.md#report-a-question-or-direct-answer). Use the packaged client with the bundle variable unset and the pinned client from a temporary export of the verified source. To reproduce the original menu failures, add only the new fixture and report comparison to a disposable export of [1c99ee7](https://github.com/lukonik/ghostflare/commit/1c99ee77a921339a8777f6478051391f5a461281). Both desktop cases stop at **Report** instead of **Report comment**. To inspect the previous confirmation and POST, use the old menu label and follow the same steps manually with the browser’s network panel open.

Run the [30 adjacent files](G15d-linked-text.md#reproduce) on both publications. Keep the comments API and browser files in the same serial group. Use the [content, database, inventory and audit checks](G15d-comment-sorting.md#reproduce) and the [preview warmup](G05f-read-more.md#worker-preview-startup).

## Verification

Both clients on Ghost and the corrected Worker passed the two focused cases at both widths. The first packaged run reached the polling deadline while the button still showed Sending. The comparison now allows three seconds to observe the transition after the one-second delay. The packaged rerun passed. Substituting the other message’s ID in the observed report URL failed all four checks on each of the pinned client and Worker. The real requests used the original ID. Both restored runs passed.

The reference pin, startup, smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. All 25 content observations agreed. All 262 migration tests passed. Independent inventory review verified six new operations in `clients/comments-ui` against the pin. The assignment, operations, evidence and review were the only manifest additions. Regeneration kept 10,202 paths in 69 groups. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 860 operations and 113 comparison files. Six classification decisions remain open.

Across 31 files, 81 shared cases passed per site and eight additional cases passed on the Worker. The site-specific assertions on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision) still record different outcomes. All 188 database tests and 130 Worker tests passed serially.

The first unconfigured preview warmup timed out after 20 seconds while browser and database checks were running. After those runs finished, the same warmup passed in 4.486 seconds. The default timeout passed in isolation in 4.189 seconds and in the full suite in 3.933 seconds. The homepage returned 200 and unconfigured Admin setup returned 503. Use the linked offline warmup with the same Node compile cache, `CI=true` and `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false`. Warnings included upstream pnpm settings, a dependency’s Node.js range, large chunks and a busy inspector port. No preview assertion or repository timeout changed.

## Review and limits

Independent code review found no blocker for canceling before confirmation or sending one report on the local publications. Sharing the two discussion fixtures preserved the edit assertions. The reviewer identified two timing differences in source. Ghost schedules the report when the reader confirms and still dispatches if the reader closes the panel during Sending. The Worker skips the request if the overlay has already closed when the delay ends. Ghost changes to Sent at dispatch. The Worker waits for success. **Cancel during Sending, slow responses and failures remain open.** The comparison did not delay or fail the network request. It measured neither notification delivery nor precise transition timing.

Independent visual review checked the presence and dimensions of 52 triples, 156 images in total, and sampled both report menus, author controls, confirmation, keyboard focus, Sending, Sent and dismissal. Compare `{packaged,ghost,worker}-{question,answer}-{guest,writer,menu,opened,cancel,cancelled,reopened,sending,sent,dismissed,writer-reload,guest-reload,reload}-{1280,390}.png` in the ignored `packages/parity/test-results/report-comment/` folder. The writer authored the reported message. The unsuffixed reload shows the reporter.

After the changed runs, 152 of the 156 current captures matched the review set byte for byte. All four differences were confined to the animated spinner in the pinned client’s Sending captures.

The [earlier phone menu difference](G15d-saved-comment.md#review-and-limits) remains visible in both `menu-390` sets and `answer-writer-390`. Ghost clips the right edge at the frame boundary. The Worker shifts the menu left to keep it inside the column. The report command remained visible and reachable in each case. The sampled panels showed only minor rendering differences. Duplicate reports, other moderation controls, screen reader output and the [release review](../sessions/phase-9.md) remain open. No exception was approved.

## Reporting while commenting is disabled

[G15d](../audit/follow-ups.md#g15--admin-and-discussion-surfaces) also covers suspension and the support link. The [existing API check](../../packages/parity/test/comments-api.test.ts#L319-L338) allows a suspended member to report another member’s answer. The [existing browser check](../../packages/parity/test/comments-browser.test.ts#L198-L234) disables and restores commenting from Admin. It does not compare reporting during the suspension.

The pinned [disabled member test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/disabled-member.test.ts#L125-L156) expects a menu only for the other member’s comment. Ghost’s [notice](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/commenting-disabled-box.tsx#L17-L36) includes Contact support when [settings supply an address](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts#L413-L429). The [Worker notice](../../apps/worker/src/source/comments.js#L688-L696) always uses the short version. This source difference needs a running comparison.

Use the direct answer thread above, under All members. Disable the questioner’s commenting from the local Admin API without hiding prior comments. Reopen the article before, during and after suspension as the same subscriber at both widths. Check the notice, support destination without opening mail, keyboard access, own and other menus, composer, replies and votes. Compare reporting the other subscriber’s answer during suspension, denied writes, the staff queue and unchanged public thread. Restore commenting. Keep expiry, hiding earlier comments, live changes within an open page and notification delivery separate.

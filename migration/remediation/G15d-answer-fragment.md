# Following an answer from an unavailable question

[Phase 8.5 · #142](https://github.com/lukonik/ghostflare/issues/142) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #138, #139 and #140.

**The notice belongs to the link that opened the article.** When a reader follows the answer on the same page, the answer comes into view and the notice stays above the discussion. Reloading the answer clears the notice. The Worker previously removed it on the first fragment change.

## Paired observations

The [fixture](../../packages/parity/comment-links.ts) published a 32-paragraph public Source article per width under **All members**. One free subscriber asked about a ferry. A second subscriber answered. A guest and the answering subscriber used separate Chrome contexts at 1280 × 800 and 390 × 844. Each opened the question after staff hid it. Staff then restored it and the author deleted it. Both readers repeated the journey on the deleted question. Sign-in messages stayed in the loopback mailbox.

The [shared comparison](../../packages/parity/test/answer-fragment.test.ts) exercised eight journeys per build on Ghost 6.85.0 with SQLite and both [local Comments UI 1.6.0 clients](G15d-saved-comment.md#two-client-builds), then on the Worker with local D1. Each journey had three steps.

| Action | Address and response | Notice | Position and highlight |
| --- | --- | --- | --- |
| Open the unavailable question | Question fragment, 200 | Above the invitation or composer | Discussion top within one pixel of 76px above center. No highlight. |
| Change only the fragment | Answer fragment, no document response | Still rendered | Answer within six pixels of center. Only its text was marked. |
| Reload the answer | Same answer fragment, 200 | Absent | Answer centered and marked again. |

Both answer checks waited for the mark to disappear and checked the position, address and notice again. The [landing check](../../packages/parity/comment-links.ts) measured two settled positions without scrolling the page to arrange a capture. On the desktop guest view, centering the answer put the notice text above the viewport. Only its lower edge was visible. On the phone and in the subscriber views the message was readable.

The count stayed at one. The question showed “This comment has been hidden.” or “This comment has been removed.” without buttons. Its original text was absent from the rendered thread and article response. The answer kept Like, Dislike and Reply. Its author also had a menu. The [parent comparison](G15d-parent-link.md) checks reader API redaction and the opposite fragment change from an answer to its unavailable parent.

## Source and correction

Ghost’s [initial lookup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L329) sets the notice when the requested comment is unavailable. The [permalink tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/permalink.test.ts#L230) cover missing targets on entry. The [fragment handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L202) updates the target separately. The [highlight timer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L965) clears the mark independently.

On [255485f](https://github.com/lukonik/ghostflare/commit/255485fba9cfa7b7a4adfbc83d02ccf4d0098bde), the Worker failed the notice check at the first switch. The [navigation handler](../../apps/worker/src/source/comments.js) now preserves the notice during a fragment change.

Independent visual review then found a black outline around the answer. Ghost renders a [row with a separate link target](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L224). Both clients passed a new row focus check. Chrome had focused the Worker’s entire article row and applied an automatic outline. The Worker now gives a temporary focus target only to the placeholder or heading used after deletion. The ordinary answer link leaves the row unfocused. An additional Worker check deletes the answer by keyboard at both widths, verifies focus on its placeholder and confirms the response below it survives. This safeguard passed before and after the focus change.

## Review and limits

The code reviewer cleared both changes. The visual reviewer compared 24 pinned and Worker pairs and 24 packaged and pinned pairs before and after the focus fix. The outline disappeared. On the final Ghost runs only the two mobile switches from a hidden question differed visibly in highlight shade. The [desktop footer difference](G15d-permalink-reply.md#limits) of about 50px remains. Read more appeared about two pixels lower on the Worker on mobile. Deletion checks did not exercise the fallback heading, cleanup on blur or the full tab order.

Independent code review flagged editing the answer after following it and before reloading. Ghost’s [edit action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L845) replaces the reply in place. The Worker rereads the discussion on save. Check the notice, scroll position and highlight after that edit separately.

Keep [staff reply counts](G15d-middle-reply.md#limits), full delete dialog behavior, off-page targets, longer threads, precise timing, other browsers, [#131 recovery](G15d-first-comment.md#whitespace-refusal) and [#45](https://github.com/lukonik/ghostflare/issues/45) open. No new exception.

## Reproduce

Follow [reference startup, smoke and shutdown](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and the [fragment comparison](../../packages/parity/README.md#follow-an-answer-from-an-unavailable-question). For adjacent comparisons use the [middle reply instructions](G15d-middle-reply.md#reproduce) with `test/middle-reply.test.ts` added to `$links`. Keep the two Ghost clients separate. Run the [sorting groups](G15d-comment-sorting.md#reproduce) with `test/comment-sorting.test.ts` in the first group. Follow the same database, content, inventory, manifest and audit steps. Use the [Worker preview warmup](G05f-read-more.md#worker-preview-startup) on the preview test, set `CI=true` and run the serial suite with the same cache at the default timeout.

Both sites detected the inverted notice and passed the restored comparison. The pin, reference smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. The reference client warned about package settings, a Node.js version range and Vite configuration. Vite warned about large Worker chunks. All 188 database tests, 130 Worker tests and 25 content observations passed. Unconfigured preview took 4.616 seconds in warmup and 3.547 seconds at the default timeout.

Seven adjacent link and reply cases passed on each build, including the switch from the answer back to its unavailable question. Both sites passed 24 other shared cases. The Worker passed three more covering stale Portal controls, a large newsletter directory and Source design. During the first group on the final Worker build, Vitest reported an unhandled “Route is already handled!” rejection at [the shared request handler](../../packages/parity/member-helpers.ts#L153) during sorting. All ten tests reported success, but the run failed. The complex migrator repeated all ten tests unchanged and they passed with a clean exit. An overlap between the shared handler and the [one-use sorting route](../../packages/parity/test/comment-sorting.test.ts) is possible. The cause remains unconfirmed.

All 228 migration checks passed. Inventory covered 10,202 paths in 69 groups. Repeated generation preserved the manifest. Independent review recovered the previous manifest by removing only the five operations and associated #142 records. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 685 operations and 99 files.

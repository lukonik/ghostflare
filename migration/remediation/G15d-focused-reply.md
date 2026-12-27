# Answering a deep reply in a focused discussion

[Phase 8.5 · #163](https://github.com/lukonik/ghostflare/issues/163) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #137, #138, #156, #157, #158 and #159.

**The seventh answer saves under the original question and points to reply 6.** The reader stays at the same article address. The new answer comes into view on desktop. On a phone the discussion stays in place and a second **Read more replies** link appears.

## Comparison

The [browser test](../../packages/parity/test/deep-replies.test.ts) publishes a public Source article under **All members**. Two free subscribers alternate a question and six replies, each answering the previous message. The author of reply 5 opens the plain article and follows **Read more replies**. Each width uses a fresh article with its own IDs. Both local Comments UI 1.6.0 builds on Ghost 6.85.0 with SQLite and the built Worker on local D1 ran in Chrome.

| Action | 1280 × 800 | 390 × 844 |
| --- | --- | --- |
| Follow the first link | Replies 4–6 appear. The address points to reply 5. | Replies 3–6 appear. The address points to reply 4. |
| Choose Reply on “Thank you.” | The empty editor has focus and a disabled submit button. The header quotes reply 6. | Same editor state and quoted reply. |
| Submit “See you there.” | The count reaches eight. Replies 4–7 appear with the new answer centered. | The count reaches eight. Replies 3–6 remain at the top of the discussion. The continuation link points to reply 7. |
| Open the new address in a fresh document | The timestamp leads to replies 4–7. Back points to reply 4. | The continuation address leads to replies 6–7. Back points to reply 6. |

On both clients and the corrected Worker, the editor closed after the save and focus returned to the discussion document’s body. Nothing was marked. The URL still pointed to the original entry reply. A fresh visit to reply 7 centered and briefly marked only the new answer. It stayed centered after the mark disappeared. The test measures the paragraph in the article viewport, with the same six-pixel tolerance as [the earlier direct link](G15d-direct-reply.md). It does not move the page for the captures.

Each submission sent one POST to `/members/api/comments/` with the article ID, published status, paragraph HTML, the question’s ID in `parent_id` and reply 6’s ID in `in_reply_to_id`. The response was 201 with a distinct ID. One GET of the question’s `replies/` followed with `limit=100` and `page=1`. It returned 200, seven replies and no further page. The questioner reread all eight published messages with the expected authors, texts and relationships. Direct entry read the article discussion, count and selected answer.

## Correction and review

The [original Worker](https://github.com/lukonik/ghostflare/blob/40768a4/apps/worker/src/source/comments.js#L465) looked for the question in the visible list. With only answers showing, it requested the count and the article’s first page after saving. The comparison stopped on desktop at those extra reads. A separate diagnostic observed both widths. The phone also marked “Which pier?” on reply 4 and moved the discussion top from −0.42px to 169.58px. Both Ghost builds kept it at −0.42px without a mark.

Ghost’s [focused thread](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/focused-thread.tsx#L48) passes the original question to the [reply form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L178). [addReply](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L132) reads that question’s answers. The [depth limit](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/reply-tree.tsx#L24) can leave the [scroll target](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L291) outside the visible thread. With a fragment present, the [highlight check](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L198) requires that fragment to match the highlighted comment. The shared test combines the [upstream depth cases](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/threads.test.ts#L5) with [the reply refresh](G15d-reply-reads.md).

The [Worker](../../apps/worker/src/source/comments.js) checks that the current focused thread belongs to the saved answer’s question. It uses the existing replies request, updates the count once and draws the focused view again. If the new answer falls beyond the last visible level, the handler stops before following the old fragment. The ordinary discussion keeps its existing question controls. No API, permissions or storage code changed.

Independent code review found no blocking issue and confirmed that the prior depth checks and the fallback for incomplete reads remain. The reviewer clarified how Vitest groups repeated failures in the reproduction steps. Independent visual review compared all 24 captures across the three clients, both widths and four states. Messages, links, controls and marks agreed. Some Worker captures, including the saved desktop view and the phone permalink, had a vertical offset of about one to two pixels. The screenshots do not establish its cause.

## Reproduce

Follow the [reference checks](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused submission commands](../../packages/parity/README.md#answer-a-deep-reply). Finish each run and let its local publication shut down before reusing ports 2874–2875. To reproduce the original failure, build a separate export of 40768a4 with only the updated [deep reply test](../../packages/parity/test/deep-replies.test.ts). Run the Worker case with `-t 'Answer the last'`. For the phone diagnostic on that export, keep the first article so the phone still has related reading below the discussion. Return from the desktop callback immediately after `seedDiscussion`. On the phone record the requests, marked text and discussion bounds after the count reaches eight and the scroll settles, before asserting the result.

For the adjacent checks use [the 29 files from #162](G15d-saved-votes.md#reproduce) with the pinned client and the same Worker build in four groups. Keep `comments-api` and `comments-browser` together in a serial group. Use the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce) and the [Worker preview warmup](G05f-read-more.md#worker-preview-startup).

## Verification

One preliminary diagnostic could not start Ghost because the preceding local publication still held port 2875. An exploratory Worker trace started before the pinned diagnostic retry. The retry passed after shutdown. The shared test then passed on the packaged and pinned clients in sequence before reproducing the original Worker failure.

The pinned client and Worker each detected 36 changed observations in eight tests, including both extra count reads. Vitest grouped them into 32 reports. The altered values existed only in the comparison.

All eight restored deep reply tests and 54 shared adjacent cases passed on both sites. The Worker passed four additional cases covering deletion focus, a repeated link during a pending read, stale Portal controls and the extended newsletter directory. The [late Best response](G15d-pending-sort.md#late-page-decision) still has different expected outcomes.

The pin, reference startup, smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. Warnings concerned pnpm settings, a client dependency’s Node.js range, Vite imports and large Worker chunks. All 25 content observations agreed. All 188 database tests and 130 Worker tests passed. The unconfigured preview took 3.887 seconds in warmup, 2.986 seconds in isolation and 2.626 seconds in the serial suite. Both final runs used the default timeout.

All 249 migration checks passed. The inventory accounted for 10,202 paths in 69 groups with no omissions or duplicates. Regeneration preserved the manifest. Independent review removed only #163’s six operations and associated records in memory and recovered the previous manifest exactly. The historical audit retains 37 scenarios, 359 operations, 66 test files and 95 proposals. Remediation adds 790 operations and 112 comparison files. Six classification decisions remain open.

## Editing in a focused thread

Independent review identified another read after a different operation. Ghost’s [editComment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L845) replaces the one edited answer under its parent. The Worker’s [replaceQuestion](../../apps/worker/src/source/comments.js) handles top-level questions only. An answer edit falls back to loading the discussion. The [earlier answer edit](G15d-edit-answer.md) covers an unavailable question and a change of fragment. It leaves the request sequence in a focused thread unchecked.

Use the same six-answer setup and enter via **Read more replies** as the author of reply 5. Edit that answer with reply 6 still visible. Compare editor focus, request sequence, addresses, count, position, highlights and the parent and child after saving and on fresh reads. This is a source finding pending a browser comparison.

## Limits

This check opens the seventh reply in a fresh document. Following the second continuation in place and returning across two depth limits remain separate. Branching, unavailable parents, moderation, simultaneous writes, failures, longer lists, resizing, paid subscriber actions and precise transition timing remain open. So do the [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [late Best page](G15d-pending-sort.md#late-page-decision) and [release gate](../sessions/phase-9.md).

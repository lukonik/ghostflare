# G15d · A first reply on Source

27 December 2026 · [#136](https://github.com/lukonik/ghostflare/issues/136) · [Shared comparison](../../packages/parity/test/first-reply.test.ts) · [G15](../gaps.md#g15)

**The second subscriber’s answer now appears under the question with a brief highlight.** Using the button saves the paragraph as typed. In Chrome, Ctrl+Enter inserts a line break before sending. Neither cancellation nor changing the sort order posts a reply.

## Comparison

The [Batch 90 handoff](https://github.com/lukonik/ghostflare/blob/55d4d5d/migration/sessions/phase-8.5.md#resume), [G15d](../audit/follow-ups.md#g15--admin-and-discussion-surfaces), [stories 15 and 21](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) define the scope. Verified #31, #32, #36 and #135 before assigning #136. The [whitespace refusal](G15d-first-comment.md#whitespace-refusal) in #131 still needs a decision.

Ghost 6.85.0 ran on SQLite with bundled Source. Both [Comments UI 1.6.0 builds](G15d-saved-comment.md#two-client-builds) ran locally. A fresh build from the pin matched the previous pinned bundle byte for byte. The production Worker build used local D1, ported Source and its own [discussion controls](../../apps/worker/src/source/comments.js) and [styles](../../apps/worker/src/source/comments.css). Each run used **All members**, two named free subscribers and an isolated mailbox. The Owner published four fresh articles, one per viewport and submission method. The first subscriber asked the same question on each through the member API.

At [55d4d5d](https://github.com/lukonik/ghostflare/commit/55d4d5d) the Worker opened a labeled textarea without the subscriber’s name or portrait. Both widths showed **Add reply** and the empty button was enabled. The shared comparison failed on that state. Separate probes found that pressing **Reply** again kept the editor open, Escape returned focus to the trigger, and Ctrl+Enter dropped the break. The saved reply already had the right parent and indentation.

| Action | Both Ghost builds and revised Worker |
| --- | --- |
| Open by click, Enter or Space | The field took focus. The active Reply action darkened. The header showed the second subscriber’s initials, name and Add your expertise. No nested reply label appeared. |
| Type and clear | **Reply to comment** appeared in the empty field. Typing enabled the accent button. Clearing restored the prompt and inactive button. Cancel remained available. |
| Close without sending | Pressing Reply again closed the empty editor and kept focus on Reply. Escape in the filled field and clicking Cancel each returned focus to the document body. Reopening showed an empty field. No write occurred. |
| Pause the POST | The spinner appeared, the field locked, both buttons remained enabled and the count stayed at one. The test then released the real request. |
| Use the button | Exactly one POST returned 201. The request and saved HTML contained one paragraph with no break. |
| Use Ctrl+Enter | Exactly one POST returned 201. The paragraph ended in `<br>` on the wire and `<br />` on reread. |
| Inspect the answer | The editor closed. The count rose to two. Only the answer was highlighted, then the mark cleared. Focus was on the document body. |
| Reload as each subscriber | Both saw the same question followed by the answer with no open editor or highlight. Fresh list reads showed the original question and a single published reply with the same reply ID, author and HTML. Its `parent_id` was the question ID and `in_reply_to_id` was null. |
| Change order with a draft | The [sorting test](../../packages/parity/test/comment-sorting.test.ts) kept the saved answer, unsent reply and unsent main comment through Oldest, Best and Newest. Reload restored Best and cleared the drafts. |

Distances are CSS pixels within the discussion. The fixture uses a single line for the question.

| Measurement | 1280 × 800 | 390 × 844 |
| --- | ---: | ---: |
| Reply portrait and saved answer from question origin, right and down | 36, 116.5 | 32, 108.875 |
| Field from portrait, right and down | 44, 40 | 40, 48 |
| Height of open form including header | 160 | 168 |
| Field height | 120 | 120 |
| Submit label | Add reply | Reply |
| Button height | 40 | 40 |
| Right and bottom inset | 8 | 4 |
| Gap between Cancel and submit | 16 | 16 |

## Sources and review

The pinned [reply test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L275) exercises an inline form with a mocked API. See [Comment and ReplyFormBox](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L171), [ReplyForm](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/reply-form.tsx), [FormEditor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/form.tsx#L80), [scrollToElement](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/helpers.ts#L217), [addReply](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L132) and [comment navigation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L128). Ghost refetches the question’s replies after creation. The Worker refreshes the discussion and count. The comparison checks the write and visible result on a single page.

Initial measurements drifted as the page scrolled between reads. Using document coordinates kept the same expected offsets during motion. Playwright rejected an editability query after Ghost removed editable status. The comparison now reads the editor’s locked state directly. Both sites detected an inverted copy of the empty button state and passed restored runs.

Independent code review found that the Worker included the gap below the field in its scroll target. The new check measured 200px against 160px on desktop before the gap moved outside the form. Independent visual review compared 26 pairs and found the missing highlight in all four saved views. The new assertion failed on the Worker before the correction. The reviewer rechecked all four saves, the controls at both widths and sample reloads. Both regression checks passed on both Ghost builds and the revised Worker. Independent reinspection cleared the fixes.

## Limits

The captures center the discussion. Some saved scenes differed by about 12–14px in whole-page position. They establish relative placement only. In a separate source review, opening an article at a parent permalink may return the Worker to that parent after a reply while Ghost targets the new answer. This path needs a browser comparison. The [reply to a reply](../gaps.md#g15) also needs a separate check of the snippet and saved relationships.

Other open cases include simultaneous replies, stale reads, replies beyond the first page, richer formatting, changing the profile, custom portraits, reopening during a pending save, refusal recovery, assistive technology, moderation and notifications. No new exception was approved.

## Reproduce

Follow the [reference checks](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [first reply comparison](../../packages/parity/README.md#compare-a-first-reply). The [adjacent comparison commands](G15d-comment-sorting.md#reproduce) cover the other 20 files. Include `test/comment-sorting.test.ts` in the first group with the packaged client on Ghost and the built Worker. Run the groups together on Ghost or separately on disposable publications. Use the same inventory, migration, content, database and Worker checks described there.

The pin, reference startup, smoke and shutdown, both frozen installs, builds, typecheck, lint and formatting passed. Vite warned about large chunks. All 188 database and 130 Worker tests passed. The Worker ran serially with a diagnostic timeout and again with a warm cache and the default timeout in CI mode. The unconfigured preview took 3.200 seconds on the latter run.

The 21 adjacent files passed 24 shared cases per site. Ghost skipped three Worker-only cases. The Worker also passed those three, covering stale Portal controls, a large newsletter directory and Source design. All 25 content observations agreed.

The inventory covered 10,202 paths in 69 groups. Repeated generation preserved the manifest. Removing only #136 from a copy reproduced the prior manifest. All 221 migration checks passed. The historical audit still has 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation now covers 646 operations and 93 files, including six operations and one file for #136. Independent evidence review found no material discrepancy. [#45](https://github.com/lukonik/ghostflare/issues/45) remains open.

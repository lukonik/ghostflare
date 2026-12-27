# G15d · Replying to a saved answer on Source

27 December 2026 · [#137](https://github.com/lukonik/ghostflare/issues/137) · [Comparison](../../packages/parity/test/nested-reply.test.ts) · [Shared steps](../../packages/parity/reply-comparison.ts) · [G15](../gaps.md#g15)

**The reply editor now identifies the answer the reader selected.** On a long answer the preview takes one line and ends after at most 100 characters. The API still returns the full plain text of that answer. The new response appears one level below it.

## Comparison

The [Batch 91 handoff](https://github.com/lukonik/ghostflare/blob/19b21be/migration/sessions/phase-8.5.md#resume), [G15d](../audit/follow-ups.md#g15--admin-and-discussion-surfaces), [stories 15 and 21](../../docs/specs/ghostflare-migration.md#reading-and-membership) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) define this comparison. Verified #31, #32, #36 and #136 and their prerequisites before assigning #137.

Each successful nested comparison used four fresh public Source articles under **All members**. Two named free subscribers signed in using a local mailbox. The first asked a question. The second answered through the member API. The questioner then responded in Chrome. Ghost 6.85.0 used SQLite and both local [Comments UI 1.6.0 builds](G15d-saved-comment.md#two-client-builds). The build from the pin matched the previous pinned bundle byte for byte. The Worker ran its production build with local D1.

The [previous Worker](https://github.com/lukonik/ghostflare/commit/19b21be) already sent the correct IDs and showed the response under the answer. In all four views the editor omitted the preview. The shared test stopped at **Identify the immediate reply**. The Worker field started 16px higher on desktop and 20px higher on the phone.

| Action | Both Ghost builds and the revised Worker |
| --- | --- |
| Click Reply, press Enter or press Space | Focus moved to the empty editor. The selected action darkened. The header showed the questioner’s initials, name, expertise prompt and a preview of the second subscriber’s answer. |
| Inspect the preview | The short answer fit the desktop line. The phone clipped it with an ellipsis. The longer answer contained repeated spaces and an encoded ampersand. The editor collapsed the spaces, displayed the ampersand and kept the first 100 characters in the preview. The narrow line clipped the text sooner. |
| Type, clear and cancel | Typing enabled submission. Clearing restored the prompt and disabled the button. Clicking Reply again closed the field and retained focus on Reply. Escape and Cancel discarded the draft and returned focus to the document body. No write occurred. Both earlier messages remained. |
| Pause the real POST | Both comments remained counted, the editor locked and a spinner appeared. Cancel and submit stayed enabled. |
| Use the button or Ctrl+Enter | One POST returned 201 on each article. The button sent one plain paragraph. The shortcut also sent a trailing `<br>`, returned as `<br />`. The request and response identified the question in `parent_id` and the answer in `in_reply_to_id`. |
| Inspect the saved thread | The editor closed, focus returned to the document body and the count reached three. Only the new response had a temporary highlight. |
| Reload as both readers | Each saw the question, answer and response in order, with no open form or highlight. Fresh list reads retained the earlier authors, IDs and HTML. The answer and response shared the question’s ID as parent. Only the response named the answer’s ID. Its `in_reply_to_snippet` held the full normalized answer. |

Measurements are CSS pixels relative to the answer or the reply portrait. The question and both answers are on the first page.

| Measurement | 1280 × 800 | 390 × 844 |
| --- | ---: | ---: |
| Reply portrait and saved response, right of the answer | 36 | 32 |
| Below a short answer | 116.5 | 108.875 |
| Below the longer answer | 141.25 | 153.875 |
| Preview line height | 19.25 | 17.875 |
| Field from portrait, right and down | 44, 56 | 40, 68 |
| Field width × height | 595 × 120 | 228 × 120 |
| Open form height | 176 | 188 |

## Sources and review

The [pinned test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L327) exercises a mocked reply. [Comment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L171) passes the selected answer to [getCommentInReplyToSnippet](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/helpers.ts#L252). [FormHeader](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/form.tsx#L236) renders the preview. The [Worker](../../apps/worker/src/source/comments.js) reads a copy of the displayed content, removes quotations and inserts the preview as text. The comparisons used plain paragraphs.

[ReplyForm](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/reply-form.tsx#L27) sends the answer ID. [addReply](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L132) supplies the question ID. The [thread graph](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/thread-graph.ts) and [reply tree](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/reply-tree.tsx) place the response. The Worker already reconstructed this relationship from the list. Its write and permission checks stayed unchanged.

Independent visual review of 26 pairs caught a one-pixel shift along the right edge of the phone editor. A new assertion measured 227.828125px on the Worker and 228px on Ghost. The [styles](../../apps/worker/src/source/comments.css) now round the mounted discussion to whole CSS pixels, like the reference frame. The assertion passed on both local clients and the Worker. The reviewer rechecked all 13 phone pairs and seven desktop pairs. The right edges aligned. The screenshots show relative placement. Independently centered pages still differed slightly in vertical position. The browser assertions checked focus and cancellation separately. Independent code review and reinspection found no blocking issue.

## Limits

Opening the article from a question or answer permalink still needs a comparison. [Ghost’s navigation hook](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L257) tracks the hash and scroll target separately. [Comment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L199) also checks the hash when highlighting. The Worker revisits an existing comment hash on refresh. These are source observations. Neither comparison here started with a hash.

Deeper threads, deleted parents, exact scrolling, zoom, intermediate widths, other browsers, rich text, permission changes, popups, stale reads, recovery during a pending save, pagination, moderation and notifications remain separate. [#131](G15d-first-comment.md#whitespace-refusal) awaits a maintainer decision. No exception was approved.

## Reproduce

Use the [reference checks](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [nested reply commands](../../packages/parity/README.md#compare-a-reply-to-a-reply). Both sites detected the original question substituted for the answer in a copied preview. Both passed restored runs. The [first reply comparison](../../packages/parity/README.md#compare-a-first-reply) also detected the inverted empty button state. A PowerShell invocation split one filename into individual characters and selected unrelated local tests. Stopped that run, removed its disposable Compose project and repeated the packaged comparison with explicit filenames.

For adjacent checks, use the [sorting comparison’s commands](G15d-comment-sorting.md#reproduce) with `test/comment-sorting.test.ts` included in the first group. Use the packaged client for these Ghost runs. Run the 21 files together or in groups on separate publications. The same instructions cover the database, Worker, inventory, manifest, migration and content checks.

The pin, reference startup, smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. Vite warned about large chunks. All 188 database and 130 Worker tests passed. The serial Worker suite ran with a diagnostic timeout and with its default timeout. After the width correction the default run in CI mode with a warm cache took 3.696 seconds for unconfigured preview.

Both local Ghost builds and the final Worker passed the first and nested reply tests. The 21 adjacent files passed 24 shared cases per site, including saved edits, discussion sorting, guest prompts and access checks. The Worker passed three more for stale Portal controls, a large newsletter directory and Source design. The Worker repeated all 27 adjacent cases after the width correction. All 25 content observations agreed.

Inventory retained 10,202 paths in 69 groups with no omissions or duplicates. Repeated generation preserved the manifest. Removing only the #137 additions in memory reproduced the earlier manifest. All 222 migration checks passed. Independent evidence review confirmed the four criteria and clarified that deliberately failing runs stop at the first article. The historical audit retained 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 653 operations and 94 files, including seven operations and one comparison for #137. [#45](https://github.com/lukonik/ghostflare/issues/45) remains open.

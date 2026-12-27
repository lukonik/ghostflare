# Hiding a reported answer while its reply stays visible

[Phase 8.5 · #185](https://github.com/lukonik/ghostflare/issues/185) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #133, #137, #138, #139, #141, #143, #144, #176, #178, #179, #180, #182, #183 and #184.

**The owner can hide the answer and restore it without reloading Source.** Readers still see “Thank you.” in its original position. While the answer is hidden, its links disappear from reader views and its text disappears from the response snippet. The report stays on the answer.

## Paired results

[Batch 139](https://github.com/lukonik/ghostflare/blob/28fedfba00ef83f5690bf23f61243e5d255d7550/migration/sessions/phase-8.5.md#resume) assigned [the disabled Hide command](G15d-source-moderation.md#moderating-the-reported-answer). The [browser comparison](../../packages/parity/test/source-moderation.test.ts) ran on Ghost 6.85.0 with SQLite using the packaged Comments UI 1.6.0 and then a build from the pinned source. The Worker used local D1. Each client had a fresh publication and a loopback mailbox.

On a public Source article under **All members**, two free subscribers exchanged three messages. Ferry Passenger asked “Which pier?”, Harbor Reader answered with two links, and Ferry Passenger replied “Thank you.” and reported the answer once. The owner used the questioner’s synthetic address but signed in only as staff. The owner opened the answer’s thread in Admin and chose **View on post** beside the answer. The new tab highlighted the answer. After the highlight cleared, the owner activated the commands by pointer at 1280 × 800 and with Enter at 390 × 844.

| Stage | Owner in the original article tab | Guest and both subscribers on fresh visits |
| --- | --- | --- |
| Before | Three comments and Hide comment. Both links pointed to the expected paths. | All three messages. The question counted two replies, one direct. The answer counted one direct reply. |
| Hidden | Two comments. Only the answer dimmed to 30% opacity. Both links and the timestamp remained. Hidden for members and the Show command replaced the answer’s usual actions. | Two comments. A blank portrait and “This comment has been hidden.” occupied the middle row without actions. The question counted one reply and zero direct replies. “Thank you.” remained below the placeholder with its usual actions. |
| Restored | Three comments, full opacity, Like, Dislike, Reply and Hide comment. The article address never changed. | All messages, links, counts, relationships and actions returned. |

The owner kept the signup invitation without a reader composer. Only the two subscribers had composers. The owner’s menu kept **View in admin** pointed at the answer throughout. The pinned build and Worker offered Copy link only while published. The packaged client omitted it in all states.

## Requests and saved state

The owner’s article sent exactly two PUTs and one GET to `/ghost/api/admin/comments/{answer-id}/` after the initial staff lookup. All three returned 200. There was no navigation or reader write.

- **Hide and Show.** The JSON envelope contained one comment with the answer ID and `hidden` or `published`. Both returned the linked HTML, the original author and creation time, the question ID as parent, null reply target and snippet, an empty replies array, zero replies, one direct reply and zero likes. The complete comparison includes editing, pinning and reaction state. Both invalidation headers named the post’s discussion, the question’s replies and the answer in that order.
- **Read after Show.** The GET had no body and returned the published answer with two additional counts, zero dislikes and one report. The original report detail stayed identical. Only the selected answer’s status changed in the flagged queue while hidden.
- **Reader checks.** Each viewer read the public list and both reply details at every stage. All returned 200. The hidden answer retained its ID and direct reply count with null HTML. The response retained both parent IDs with `[removed]` as its snippet. Neither the article source nor the reader documents contained the hidden link text or destinations. The reader documents omitted staff email, report identifiers and staff permission fields. All 18 attempts per client by these viewers to change the answer’s visibility returned 403 and `NoPermissionError`. After Show, the original staff and reader checks passed again.

## Correction and review

Ghost’s [moderation test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L274-L299) exercises a reply. The [menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx#L42-L116) permits hiding a reply with children. Its [actions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L174-L257) retain the hidden reply and read it again on Show. [Comment visibility](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L130-L159) distinguishes the owner from other readers. The [response mapper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js#L60-L72) removes the hidden snippet.

On the original Worker the first **Hide comment** check failed because the button was disabled. [Source](../../apps/worker/src/source/comments.js) now offers Hide on replies regardless of their children. The existing redraw keeps the descendants and retains the hidden object only in the current staff discussion. The [View on post comparison](../../packages/parity/test/view-on-post.test.ts) now requires an enabled command for both replies. The staff API, public redaction rules, top-level controls and permissions did not change.

Independent code review found no blocker. The reviewer flagged a misleading reference to the answer’s author in the manifest. The record now distinguishes the owner’s view from the subscriber’s answer. The command applies to all replies, while this test covers one visible child.

Independent visual review covered all 90 captures. The reported answer alone dimmed for the owner, and the response stayed below the placeholder for all three readers. Both Ghost clients clipped the right side of the menu at 390 pixels. The Worker shifted the menu left, keeping the labels visible. The Worker discussion sat a few pixels higher on the phone and the desktop footer lower. These [earlier differences](G15d-source-moderation.md#correction-and-review) remain open. The images alone do not establish keyboard focus or navigation.

## Reproduce

Follow the [reference instructions](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [paired commands](../../packages/parity/README.md#hide-and-restore-a-reply-on-source). To see the initial failure, use a disposable copy at [28fedfb](https://github.com/lukonik/ghostflare/commit/28fedfba00ef83f5690bf23f61243e5d255d7550) with the updated moderation test. Build the Worker, set `PARITY_WORKER=1` and run `pnpm parity test/source-moderation.test.ts -t "reported answer" --reporter=verbose`.

Compare `{packaged,ghost,worker}-{owner,menu,guest,author,reader}-{before,hidden,restored}-{1280,390}.png` under the ignored `packages/parity/test-results/answer-moderation/` directory. The author asked the question and the reader wrote the answer. Repeat the [five adjacent groups](G15d-view-on-post.md#reproduce), [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce) and [offline preview and serial Worker tests](G05f-read-more.md#worker-preview-startup).

## Verification and limits

Both local Ghost clients and the Worker passed both moderation cases. The pinned client and Worker each caught four intentionally changed counts across the two cases and eight altered fragments from #183. Restored and adjacent comparisons passed 90 shared cases per site across 39 files and eight additional Worker cases. Ghost skipped the eight Worker-only cases. Site-specific assertions preserve the open differences on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision).

The pin check, reference startup, smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. The client build reported pnpm settings warnings, the `i18next-parser` Node version range, Vite configuration advice and plugin timings. Vite flagged large Worker client chunks. All 25 content observations agreed. All 192 database tests and 130 Worker tests passed. The unconfigured preview passed in isolation with the warm-up allowance and default timeout, then in 2.440 seconds in the serial suite.

The inventory and manifest checks covered 10,202 paths in 69 groups without omissions or duplicates. Six decisions remain pending. Independent review confirmed 12 operations on 12 distinct paths in three groups and preservation of prior records. All 290 migration checks passed. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation covers another 969 operations in 121 comparison files, reusing the file from #184.

The comparison covers a published answer with one visible response. Top-level questions, other roles, concurrent edits, more descendants, pinning, sorting or reloading while hidden, simultaneous staff and reader sessions, failed requests, distributed invalidation and notifications remain separate. After a reload, use Admin to restore a hidden answer. No exception was approved. [Release review](../sessions/phase-9.md) remains blocked.

## View in admin

The [staff link](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx#L44-L73) points to `/ghost/#/comments/?id=is:{message-id}`. This comparison verifies the destination string only. Ghost [reads the selected ID](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/comments.tsx#L31-L47), [filters the list](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/comments.tsx#L93-L120) and [offers Show all comments](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/comments.tsx#L189-L195). The [Worker list](../../apps/worker/src/admin/comments.tsx) reads the filter parameter and does not use the selected ID. This is a source finding pending browser comparison.

From the published answer and its response, follow View in admin as the staff-only owner. Compare each selected row, list request, visible controls, Show all comments and Back at both widths. Verify the report, permissions and discussion remain intact. Keep hidden targets, other filters, moderation and pagination separate.

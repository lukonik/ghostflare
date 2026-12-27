# Hiding and restoring the last reply on Source

[Phase 8.5 · #184](https://github.com/lukonik/ghostflare/issues/184) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #133, #137, #138, #139, #141, #143, #176, #178, #179, #180, #182 and #183.

**Hide removes the response from readers’ discussions. The owner can still see it and choose Show in the same tab.** The owner’s visible count excludes the hidden reply, even though the text remains on screen.

## Paired results

[Batch 138](https://github.com/lukonik/ghostflare/blob/75411e81a1c28f55ad22bdf1fd1c2bb06a156d79/migration/sessions/phase-8.5.md#resume) assigned the [disabled Hide command](G15d-view-on-post.md#hide-and-show-on-source). The [Chrome comparison](../../packages/parity/test/source-moderation.test.ts) ran first on Ghost 6.85.0 with SQLite, using the packaged Comments UI 1.6.0 and a build from the pinned source. The Worker used local D1. The [fixture](../../packages/parity/discussion-fixture.ts) uses separate sessions and loopback mail.

At 1280 × 800 and 390 × 844, two free subscribers commented on a fresh public Source article under **All members**. Ferry Passenger asked “Which pier?” and reported Harbor Reader’s two-link answer once. The owner shared Ferry Passenger’s synthetic email but signed in only to Admin. From the answer’s thread panel the owner chose **View on post** beside “Thank you.” The new tab highlighted that response. After the highlight cleared, the owner opened its menu and activated the command by pointer at 1280 and with Enter at 390.

| State | Owner in the same article tab | Guest and both subscribers on fresh visits |
| --- | --- | --- |
| Published | Three comments. Like, Dislike, Reply and the menu with Hide comment. | All three messages. The question has two replies and the answer has one direct response. |
| Hidden | Two comments. The dimmed response retains the byline and timestamp link. Hidden for members and the menu replace the other actions. Show comment is available. | Only the question and answer. The question has one reply and the answer has no direct response. The response’s detail endpoint returns 200 with hidden status and null HTML. |
| Restored | Three comments. The response, actions and Hide comment are back. | The complete conversation, original relationships, text and counts return. |

All three clients retained the article fragment, both links to the route at `/maps/` and `/updates/`, and the link back to the selected response in Admin. The pinned build and Worker offered **Copy link** only when published. The packaged client omitted it throughout. The owner kept the signup invitation without a reader session or composer. Both subscribers retained their composers. The guest had neither a composer nor a comment menu.

## Staff requests and responses

The owner’s article sent exactly the following moderation requests after the initial lookup, without navigation or a reader write. Each used `/ghost/api/admin/comments/{response-id}/` without query parameters. Both PUT bodies used the same ID as the URL.

| Action | Request | HTTP 200 response on both sites |
| --- | --- | --- |
| Hide | PUT with `{"comments":[{"id":"{response-id}","status":"hidden"}]}` | Hidden status and the original paragraph. The counts were replies, direct replies and likes, all zero. |
| Show | PUT with the same body except for `published` | Published status with the same paragraph and three zero counts. |
| Reload the restored reply | GET without a body | Published status with two additional zero counts for dislikes and reports. |

The test compares each complete JSON document against the [thread fixture](../../packages/parity/admin-thread-fixture.ts), including the author, original creation time, both parent IDs, answer snippet, unchanged editing and pin state, empty replies and reaction flags. Both writes named the post list, the question’s replies and the individual response in `X-Cache-Invalidate`, in that order. These headers do not establish distributed invalidation.

At every stage the guest and both subscribers attempted the opposite visibility on the staff path. All 18 requests per client returned 403 and `NoPermissionError`. The public article, list and detail responses omitted the hidden words. The reader API responses omitted staff email, report ID and private permission fields. The report detail and flagged queue stayed equal to their original values. The final Admin thread reads, staff denials and public discussion matched the original fixture.

## Correction and review

Ghost’s [reply test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L274-L299) checks the label. The [actions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L174-L257) change the count, retain the hidden row and read the restored comment. The [menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx#L42-L119) removes Copy link while hidden.

The original Worker failed at **Hide comment** because the command was disabled. [Source](../../apps/worker/src/source/comments.js) now enables it on a reply with no direct responses or rendered children. Only the actual reply object hidden in this discussion is retained. Fresh public results cannot inherit the marker by ID. The owner’s commands use the existing same-origin staff endpoint. Show refreshes the display fields without copying private staff fields into the discussion.

With the controls enabled, the first Worker PUT returned two extra totals. Ghost’s [Admin edit](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-controller.js#L96-L110) and [Admin read](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-controller.js#L166-L176) differ in how they load [count relations](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L260-L315). The [Worker mapper](../../apps/worker/src/comments/output.ts) now omits those two totals on moderation edits. The subsequent read still includes them.

Independent code review found no blocker. The [earlier comparison](../../packages/parity/test/view-on-post.test.ts) still verifies that opening the menu sends no write. It now requires the final response’s Hide command to be enabled and separately records the parent difference below.

Independent visual review covered 90 captures. The three fresh reader views matched in message visibility, counts and layout. At 390 pixels Ghost clips the right side of the menu in all three states. The Worker keeps the entire menu visible. The owner’s discussion sits about six pixels higher on the Worker at 390 pixels. At desktop width the Worker footer sits about 44 pixels lower and its subscription field is cut off by the viewport. These [earlier differences](G15d-view-on-post.md#limits) remain open. The screenshots do not establish focus order or screen reader behavior.

## Reproduce

Follow the [reference](../../docs/reference.md), [workspace](../../docs/workspace.md) and [paired browser commands](../../packages/parity/README.md#hide-and-restore-a-reply-on-source). For the original failure, use a disposable copy at [75411e8](https://github.com/lukonik/ghostflare/commit/75411e81a1c28f55ad22bdf1fd1c2bb06a156d79) with the new comparison, rebuild and run it on the Worker. With the updated Source files alone, expect extra `count.dislikes` and `count.reports` on the first PUT.

Compare `{packaged,ghost,worker}-{owner,menu,guest,author,reader}-{before,hidden,restored}-{1280,390}.png` in the ignored `packages/parity/test-results/source-moderation/` directory. The author is the questioner and the reader wrote the answer. Use the same [five adjacent groups](G15d-view-on-post.md#reproduce), [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [offline preview and serial Worker tests](G05f-read-more.md#worker-preview-startup).

## Verification and limits

Both Ghost clients and the Worker passed the focused comparison. The pinned build and Worker each caught two incorrect owner counts and eight changed fragments in the preceding comparison. All four restored runs passed. Across 39 files, all 89 shared cases passed on each site. The eight Worker-only cases passed and were skipped on Ghost. The observations on #131, #155 and #169 preserve the differences awaiting maintainer decisions.

The pin check, reference startup, smoke and shutdown, both frozen installs and builds, typecheck, lint and formatting passed. The client build reported pnpm setting warnings, an `i18next-parser` Node range warning, Vite configuration advice and plugin timings. Vite flagged large Worker client chunks. All 25 content observations agreed. The 192 database tests and 130 Worker tests passed. The isolated preview passed with the warm-up allowance and the default timeout. The preview case took 3.435 seconds in the serial Worker suite.

All 287 migration checks passed. Independent inventory review verified 14 distinct paths in three groups, with 11 port and three replacement operations. Regeneration matched across 10,202 paths in 69 groups with no omissions or duplicates. Six decisions remain pending. Removing the new assignments preserved prior records. The historical audit covers 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation covers another 957 operations and 121 files.

The comparison leaves sorting or reloading while hidden, other moderation, extra replies, simultaneous staff and reader sessions, lost responses, concurrent edits, other roles, pinning, reverse navigation, notifications and exact animation timing open. A refresh can remove the retained response from the owner’s view. Use Admin to restore it. No exception was approved. [Release review](../sessions/phase-9.md) remains blocked.

## Moderating the reported answer

The [View on post comparison](../../packages/parity/test/view-on-post.test.ts) still finds **Hide comment** enabled on both Ghost clients and disabled on the Worker for the selected answer itself. That answer has a direct response. The [existing reader comparison](G15d-middle-reply.md) covers the unavailable middle reply without this owner interaction.

Follow the reported answer instead of the last reply in the same fixture. Compare Hide and Show in the owner’s open article. Check the two links, dimmed answer and surviving “Thank you.” against fresh guest and subscriber views. Compare the reader placeholder and snippet, staff requests and responses, counts, original report, permissions and complete restoration. Keep the top-level question, other moderation, pinning, notification delivery and simultaneous sessions separate.

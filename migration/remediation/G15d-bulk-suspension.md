# Hiding a subscriber’s previous comments across articles

[Phase 8.5 · #206](https://github.com/lukonik/ghostflare/issues/206) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #132, #133, #135, #137, #138, #139, #140, #141, #142, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188, #189, #190, #191, #192, #193, #194, #195, #196, #197, #198, #199, #200, #201, #202, #203 and #204.

**Enabling commenting restores the editor and leaves the old comments hidden.** Both Ghost 6.85.0 clients and the Worker retained the original report, the reply to the hidden answer and the subscriber’s earlier comment in Admin. No application change was needed.

## Two articles, one suspension

[Batch 160](https://github.com/lukonik/ghostflare/blob/cbba4dac6eaa8ec103c31ea850630dfd81176870/migration/sessions/phase-8.5.md#resume) assigned this [unchecked branch](G15d-moderation-keyboard.md#hiding-earlier-comments-during-suspension). The [earlier comparison](G15d-reported-answer.md) checked the box and cancelled, then confirmed with the box clear.

At each width, a free subscriber posted “Board at the west gate.” on one public Source article. On a second article, another free subscriber asked “Which pier?” The first subscriber answered with [two links](../../packages/parity/discussion-fixture.ts). The questioner replied “Thank you.” and reported the answer. The owner shared the questioner’s synthetic address in a separate browser context and signed in only to Admin. The publication allowed **All members**. Mail stayed local.

The [browser check](../../packages/parity/test/bulk-suspension.test.ts) ran on local Ghost with SQLite using the packaged and pinned Comments UI builds, then on the Worker with local D1. Each run used Chrome at 1280 × 800 and 390 × 844. The same two subscribers used fresh articles at the second width. Assertions on rows and reports use the current article and comment IDs.

| Owner action | Observed on all three clients |
| --- | --- |
| Choose **Disable commenting** on the reported answer | The dialog named the answering subscriber. **Hide all previous comments** had focus and was clear. |
| Press Space, then Tab twice | The checkbox stayed checked. Focus moved from the checkbox to Cancel and then Disable comments. There was no member write or comments refresh. |
| Confirm with Enter | Focus returned to the document body. The answer and the earlier comment each showed **Hidden**, a disabled indicator and **Show**. The question and response stayed published. |
| Choose **Enable commenting** on the same answer | Focus returned to the menu trigger. Both disabled indicators cleared. The two **Hidden** labels and **Show** actions remained. |

Each action sent one JSON POST to `/ghost/api/admin/members/{answer-author-id}/commenting/` followed by the action name. Both returned 200. Each was followed by one GET of the same default Admin comments list, with the same date filter, descending creation order, limit of 100, relations and counts.

| Action | JSON body | Returned member and refreshed staff rows |
| --- | --- | --- |
| `disable` | `{"reason":"Disabled from comment {answer-id}","hide_comments":true}` | Posting disabled, submitted reason, no expiry |
| `enable` | `{}` | Posting allowed, null reason and expiry |

Staff retained all four original bodies, timestamps, authors, post IDs and reply relationships. The question kept two replies including one direct answer. The answer kept one direct reply and one report. The filtered report queue retained the answer, and the separate report read matched the original record, including the reporter. The member restriction applied only to the answering subscriber.

## Fresh visits

The guest and both subscribers opened each article before suspension, after suspension and after enabling. The public counts exclude hidden messages. The guest remained signed out, and the questioner retained the editor and posting permission throughout.

| Stage | Reported discussion | Earlier article | Answering subscriber |
| --- | --- | --- | --- |
| Before | Three messages including the linked answer | One comment | Editor on both articles |
| Disabled | Two published messages with a placeholder between them | Zero comments, no placeholder | Disabled notice on both articles |
| Enabled | Same two messages and placeholder | Still zero comments | Editor back on both articles |

The placeholder had a blank avatar and no actions. The published response retained the question as parent and the answer as its immediate target. Its snippet changed to `[removed]`. The public question counted one reply and zero direct replies. The answer still counted one direct reply. Both hidden details returned null HTML even to their author. The article, visible rows and public comment responses withheld the earlier text, linked answer and destinations. Public comment responses also withheld the report ID, report count, member emails and commenting permissions.

While suspended, the subscriber tried a new top-level comment on each article. Both requests returned 403 with `NoPermissionError` and the saved reason. After enabling, both subscribers’ free accounts returned `can_comment: true` and `commenting.disabled: false`. The comparison checks the restored controls and permission without adding another message.

## Source and coverage

- Ghost’s [dialog](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/disable-commenting-dialog.tsx#L27-L69) passes the checkbox value to the [answer menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-menu.tsx#L39-L54). The [member commands](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/api/members.ts#L521-L544) refresh the list. The [indicator](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-header.tsx#L65-L75) uses the member’s effective permission. See the [Admin tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/comments-mutations.acceptance.test.tsx#L52-L154) and [Worker controls](../../apps/worker/src/admin/comments.tsx).
- The [endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/member-commenting.ts#L34-L51) calls the [member service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/services/member-bread-service.js#L787-L830). After saving the restriction it asks the [comment service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-service.js#L1006-L1011) to hide that member’s published comments. Enabling updates permission alone. The [Worker route](../../apps/worker/src/auth/audience.ts) uses a [conditional D1 batch](../../packages/database/src/members.ts#L429-L467). The comparison covers successful writes. It does not establish equivalent handling of a failure between writes.
- The [public route](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/comments/routes.js#L18-L35) checks permission. The [model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L231-L258) preserves the path to a visible reply. The [serializer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js#L56-L79) redacts hidden snippets. See the Worker’s [permission check](../../apps/worker/src/comments/index.ts), [reply selection](../../packages/database/src/comments.ts) and [response mapping](../../apps/worker/src/comments/output.ts). The [discussion](../../apps/worker/src/source/comments.js) renders the placeholder independently of the subscriber’s posting rights.

## Reproduce

Use the [reference commands](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused comparison](../../packages/parity/README.md#hide-previous-comments-across-articles). Use each publication’s own IDs, creation times and origin. On pinned Ghost and the Worker, changed mode should fail eight checks per width. The restored runs should pass. The changes affect only copies of observations.

Repeat the [first five adjacent groups](G15d-view-on-post.md#reproduce) and [next two groups](G15d-return-last-reply.md#reproduce) with the pinned client. Add `pnpm parity test/hidden-only-answer.test.ts --reporter=verbose` for both restoration orders and keyboard moderation. Run Ghost first for each group. Repeat the [content, database, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [Worker preview and serial suite](G05f-read-more.md#worker-preview-startup).

## Verification and review

The packaged run passed. Pinned Ghost and the Worker each caught 16 deliberate changes and passed the restored comparison. At each width the changed run cleared the submitted choice, removed the staff report count, exposed each hidden body in its author’s detail, increased both guest counts after enabling and reversed both subscribers’ restored permissions. The real requests and responses stayed intact.

Independent code review found that the public field check would have allowed a `commenting` object with only a disabled flag. Neither site returned one. The comparison now rejects that key as well as the reason and permission fields. We reran the packaged client, both changed runs and both restored comparisons. No check or deadline was relaxed.

Independent visual review covered 46 matched scenes across 138 captures. In `packages/parity/test-results/bulk-suspension/`, match `packaged`, `ghost` and `worker` by scene and width.

- In `checked-390`, the checked box and stacked actions fit the phone. In `owner-disabled` both affected rows display **Hidden** and **Show**. In `owner-enabled` the report count remains one and the ellipsis has a focus ring.
- In `reader-thread-disabled` the notice appears above the question, placeholder and response. In `reader-earlier-enabled` the editor returns above an empty discussion. The questioner keeps the editor on both articles.
- The [surrounding Admin differences](G15d-reported-answer.md#verification-and-review) remain visible in `owner-before`, including navigation, filters, row separators and the desktop analytics panel. Captures cover only the visible rows. Browser focus checks do not establish spoken output.

Independent inventory review confirmed 13 operations on 13 pinned paths across Admin, Admin X Framework, Comments UI and Ghost. Twelve are ports. A conditional D1 update replaces the bulk database operation. Removing the additions recovered all previous work records. Repeat generation verified 10,202 paths in 69 groups with six decisions pending. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 1,240 operations and 126 comparison files.

The reference pin, startup, smoke check and shutdown passed. Both frozen installs and builds, typecheck, lint and formatting passed. The pinned toolchain warned about pnpm settings, the Node range for i18next-parser and Vite configuration. Vite reported large Worker chunks. All 25 content comparisons, 194 database tests, 130 Worker tests and 348 migration tests passed. The unconfigured preview passed alone and in the serial suite at the default timeout.

Across 44 comparison files the case names matched. All 115 shared cases passed on each site, and the Worker passed the eight cases skipped on Ghost. Neither the focused test nor any adjacent group needed a retry for a failed comparison. The observations on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision) still require decisions. The [#205 accessibility decision](G15d-moderation-keyboard.md#accessibility-decision) is also open. This comparison does not cover live changes in open tabs, other filters, multiple reports, concurrent moderation, failed writes or notification delivery.

## Expiry of a temporary suspension

Neither the [unchecked Admin confirmation](G15d-reported-answer.md) nor this comparison used an expiry. Ghost’s [member rule](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/commenting/member-commenting.ts#L34-L42) and the [Worker’s permission calculation](../../packages/database/src/member-commenting.ts) distinguish the stored restriction from effective permission. The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/member-commenting.test.js#L288-L323) and [local database checks](../../packages/database/test/comments.test.ts#L485-L498) cover stored dates. The [shared API check](../../packages/parity/test/comments-api.test.ts#L306-L321) rejects invalid input.

Under [G15d](../audit/follow-ups.md#g15--admin-and-discussion-surfaces), use the same reported answer and visible response on a single article. As owner, set a future expiry through the Admin API with `hide_comments: false`. Compare fresh Admin and member reads and both subscribers’ article visits before and after expiry without an intervening enable. Verify the indicator, menu, saved reason, effective permission, visible discussion and report. Try one new top-level post by the answering subscriber before expiry and again afterwards. Keep already open tabs, exact boundary timing, other moderation, failures and notifications separate.

[Release readiness](../sessions/phase-9.md) remains blocked.

# Revisit hidden questions without replies

[Phase 8.5 · #194](https://github.com/lukonik/ghostflare/issues/194) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #132, #133, #137, #138, #139, #140, #141, #142, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188, #189, #190, #191, #192 and #193.

[Batch 148](https://github.com/lukonik/ghostflare/blob/4b9d72671b1994e90ce5c50a38139f9efa2f3ef6/migration/sessions/phase-8.5.md#resume) assigned [two plain article visits](G15d-revisit-question.md#hidden-questions-without-replies). The [browser comparison](../../packages/parity/test/hidden-questions.test.ts) uses public Source articles under **All members**. Ferry Passenger asks “Which pier?” On the second article, Harbor Reader then asks “Which day?” The fixture waits 1.1 seconds between submissions and checks that the second timestamp is later. Both readers are free subscribers. The owner signs in only to Admin, separately from the subscriber with the same synthetic address.

## How Ghost decides what to show

The [moderation tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L235-L312) cover both mocked discussions. Ghost’s [comment query](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L126-L160) keeps a hidden question in public lists only when it leads to a visible descendant. The [public detail](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js#L136-L152) keeps the status but omits the body. Neither question in this comparison has replies.

On a plain visit, [initAdminAuth](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L160-L215) checks the moderator role and replaces the first page with the staff discussion even when the public list is empty. The [comment component](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L127-L159) dims the question and keeps its [staff controls](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L525-L562). [Hide and Show](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L182-L258) adjust the count by one. Show also reads back the published question.

The [discussion](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/content.tsx#L75-L149) uses pagination to style the invitation. The [invitation text](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/cta-box.tsx#L12-L24) follows the public count. The first packaged run expected “Join the discussion” wherever the owner saw a row. Both widths showed “Start the conversation” after hiding the only question and again on return. The corrected comparison checks the count and the visible rows separately.

## Results

Both Ghost clients and the corrected Worker agreed at both widths. The owner used the pointer on desktop and Enter on the phone to hide “Which pier?” and later restore it. The count excludes hidden questions, including when the owner can read them.

| Observation | Only question | Two questions |
| --- | --- | --- |
| Before Hide | One comment, “Which pier?” | Two comments in Best order, “Which day?” then “Which pier?” |
| Owner after Hide and on a plain return | Zero comments, “Start the conversation” and the dimmed question | One comment, “Join the discussion” and both questions in the original order. Only the older question dimmed. |
| Guest and both subscribers on fresh visits while hidden | No row or placeholder. The invitation and empty editors say “Start the conversation”. | Only “Which day?” appears. The invitation and empty editors say “Join the discussion”. |
| After Show and on reload | One comment with its original text, author and controls | Both questions in the original order and Best available again |

The owner kept the author name, timestamp link, **Hidden for members**, **View in admin** and **Show comment**. The hidden body had 30% opacity. Show returned the text to full opacity and restored the reactions, Reply and **Hide comment**. The staff session had the sign-up invitation and no member editor throughout. The owner and guest saw the sort menu only with two published questions.

### Requests and permissions

- Each staff visit read the role and then the first page of the article’s Admin discussion in Best order, with a limit of 20. Both requests returned 200. The page included the full body and author even when the public list was empty.
- Hide and Show each sent one PUT with the selected ID and status. Both returned 200 and [invalidated the discussion and question detail](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-controller.js#L96-L135). Show then sent one detail GET without a member UUID. The response contained the original published question with no replies.
- A guest and both subscribers visited before Hide, after Hide, after the owner returned and after Show. While hidden, the text was absent from the raw article, the public list and the question detail. The public JSON omitted addresses, report counts and posting permissions. All three readers received 403 when requesting the staff list or trying Show.
- Each subscriber's account still allowed posting at every stage. Each saw an editor and the expected actions on every published question. The guest saw no moderation menu.

## Worker correction

In a disposable copy, run the new cases and their [shared opacity helper](../../packages/parity/comment-links.ts) with the Worker built from [4b9d726](https://github.com/lukonik/ghostflare/blob/4b9d72671b1994e90ce5c50a38139f9efa2f3ef6/apps/worker/src/source/comments.js#L939-L1033). Both desktop cases failed at “Question controls / owner-revisit”. The public list correctly omitted the hidden question. With no rows to render the Worker never checked the owner’s role. When a second question remained, the staff lookup obtained the hidden text but there was no row to receive it.

The [Source client](../../apps/worker/src/source/comments.js) now starts the role check on the first page independently of visible rows. On a plain visit it inserts missing hidden questions without replies in staff order, retaining only display fields. The two lists must each fit on one page. The lookup cannot insert a row into a replaced list, a pending sort or a comment link. The public query, permission checks, staff endpoints and storage are unchanged.

Independent code review found no blocker for the two cases. A staff discussion spanning multiple pages, a question with hidden replies only, direct links to hidden questions without replies, sorting and concurrent changes require separate checks. Keep [pinning](G15d-revisit-question.md#pinning-a-published-question), failed detail reads, staff also signed in as a reader, other roles, hosted invalidation and notifications separate.

## Reproduction

Follow the [reference instructions](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#revisit-hidden-questions-without-replies). Compare 1280 × 800 and 390 × 844 using the packaged Comments UI 1.6.0 and a separate build from the pin, both with local Ghost 6.85.0 and SQLite. Then use the Worker with local D1. Use the local mailbox throughout. Each publication supplies its own URLs, IDs and creation times.

For the adjacent comparisons use the [five groups](G15d-view-on-post.md#reproduce) and run the following for each site as a sixth group. Run each Ghost file before its Worker counterpart.

```powershell
pnpm parity test/view-on-post.test.ts test/source-moderation.test.ts test/view-in-admin.test.ts --reporter=verbose
```

Use the [content, database, inventory, manifest and release audit checks](G15d-comment-sorting.md#reproduce) and [serial Worker checks with preview warm-up](G05f-read-more.md#worker-preview-startup).

## Visual and inventory review

Independent visual review covered all 80 scenes across 240 captures at contact-sheet scale. The reviewer also inspected ten scenes at full size, seven across all three clients and three between pinned Ghost and the Worker. Counts, bylines, question order, prompts, dimming and restored states agreed at the inspected scales.

- Compare `pair-menu-revisit-390` for the owner’s hidden question. Both Ghost menus extend past the right edge of the discussion. The Worker moves the menu left to fit. **Pin comment** appears black in both Ghost clients and disabled in gray on the Worker. No pin was attempted.
- In `only-menu-before-390` the packaged client omits **Copy link** for the published question. Pinned Ghost and the Worker include it. All three omit it while hidden. The comparison checks each client’s expected menu explicitly.
- The desktop Worker footer sits lower in `only-author-hidden-1280`. The discussion aligns in that capture. The test centers the discussion and cannot establish exact scroll offsets. The screenshots alone do not verify keyboard focus or navigation.

Independent inventory review confirmed six Comments UI operations and five Ghost operations on 11 distinct pinned paths. Removing the #194 additions recovered the prior manifest exactly. Both groups remain in progress. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,093 operations and 123 comparison files.

## Verification and limits

- Pinned Ghost and the Worker each caught 24 deliberate changes. In each case at each width the test omitted the hidden row from the staff observation, supplied stale counts on return and reload, reversed the guest invitation, supplied the hidden body in the author's detail observation and substituted a hidden status after Show. Both restored comparisons passed.
- The first adjacent run loaded the older helper module before the existing opacity check moved into it. All 11 cases in `source-moderation.test.ts` then reported a missing function. The two other files in that group passed. All 11 cases passed in a fresh process. The extracted check is unchanged.
- Pin verification, reference startup, smoke and shutdown, both frozen installs and builds, typecheck, lint and formatting passed. The pinned client toolchain warned about pnpm settings, the supported Node range of i18next-parser and Vite configuration. Vite reported large Worker chunks.
- All 25 content comparisons, 193 database tests, 130 Worker tests and 322 migration tests passed. The unconfigured preview passed with the warm-up allowance, separately at the default timeout and in the serial suite at the default timeout. Regeneration verified 10,202 paths in 69 groups with six pending decisions.
- Across 41 files, the two new cases and 100 adjacent cases passed on each site. Eight additional Worker cases passed. The observations on [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [the late Best page](G15d-pending-sort.md#late-page-decision) and [the unsaved edit](G15d-reply-draft.md#draft-loss-decision) still record differences awaiting maintainer decisions.

No exception was approved. [Release readiness](../sessions/phase-9.md) remains blocked.

# Return to a hidden question on Source

[Phase 8.5 · #193](https://github.com/lukonik/ghostflare/issues/193) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #133, #137, #138, #139, #140, #141, #142, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188, #189, #190, #191 and #192.

[Batch 147](https://github.com/lukonik/ghostflare/blob/83f47c563bac72313ad1c29aec7041594dbf7132/migration/sessions/phase-8.5.md#resume) assigned [two return paths](G15d-question-moderation.md#returning-to-a-hidden-question). In both [browser cases](../../packages/parity/test/source-moderation.test.ts), the owner opens the question through **View on post** in Admin and chooses **Hide comment** on Source. The owner signs in only to Admin, in a separate browser context from a free subscriber with the same synthetic address.

Each path and width uses a separate public article under **All members**. Ferry Passenger asks “Which pier?” Harbor Reader answers with two links labeled “the route” to `/maps/` and `/updates/`. Ferry Passenger replies “Thank you.” to the answer and reports it once. Both subscribers can post. The tests use each publication’s own URLs, IDs and dates, with all sign-in messages kept in a local mailbox.

## How Ghost chooses the display

The [upstream moderation tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L218-L272) cover hidden comments and restoring a question. In [initial setup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L316-L366), the client checks whether the target is [published](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L237-L246). After confirming the moderator role, [initAdminAuth](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L160-L215) reads the first staff page. It adopts those comments on the plain article and keeps the initial public rows on a comment link. The [public mapper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js#L136-L152) omits hidden text.

For a moderator, [the comment component](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L126-L159) shows the byline and controls even when [the body is absent](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L470-L475). The [staff menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx#L37-L45) dispatches [showComment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L214-L257), which reads the published question after the write, replaces it and adds one to the count.

## What the owner sees

At 1280 × 800 and 390 × 844 both Ghost clients and the corrected Worker agreed. The first visit highlighted only the question. After the mark faded, the owner used the pointer on desktop and Enter on the phone to hide the question. Its text dimmed to 30% opacity and the count fell from three to two. The links and nested response remained fully visible.

| Stage | Fresh visit to the plain article | Reload of the question link |
| --- | --- | --- |
| While hidden | The dimmed question text appeared. There was no notice. | “The linked comment is no longer available.” appeared. The question body was absent, with no highlight. |
| After **Show comment** | The question returned to full opacity. There was no notice or highlight. | The question reappeared at full opacity. The unavailable notice remained. Nothing highlighted. |
| After the next reload | The published question appeared without a notice or highlight. | The notice cleared and only the question highlighted briefly. |

Both return paths showed Ferry Passenger’s byline, timestamp link, **Hidden for members** and a working **Show comment** menu above both replies. **View in admin** targeted the question. The staff-only owner saw **Sign up now** and no member composer. Show restored the count to three, the reaction and reply controls and **Hide comment**. The address stayed on the selected path. The test checks both occurrences of the questioner’s name because the response has the same byline.

## Reads, writes and reader views

- On each return the owner’s browser read the staff role and then page one of the article’s staff discussion in Best order with a limit of 20. Both returned 200. The staff list included the full hidden question, both replies, one report on the answer and the original snippet on the response.
- Hide and Show each sent one PUT to the question’s Admin endpoint with the ID and requested status. Both returned 200 and invalidated the public discussion and question detail. Show then requested the same detail once without a member UUID. Its 200 response included both replies in order. Reloading the article read the published staff page again.
- A guest and both subscribers visited before Hide, after Hide, after the owner returned and after Show. While hidden, they saw a placeholder without actions above the linked answer and response. The question text was absent from the raw article, public list and three detail responses. The public JSON omitted private addresses, the report ID, report counts and posting permissions. Fresh visits after Show restored the original discussion.
- All three readers received 403 on attempts to moderate at each stage, read the staff discussion while hidden or open the staff thread before and after the sequence. Both subscribers retained their composers and posting permissions. The [fixture](../../packages/parity/admin-thread-fixture.ts) verified the report and thread again after restoration. Only the answer’s parent status changed in the report queue while hidden.

## Correction

Run the new cases against the Worker built from [83f47c5](https://github.com/lukonik/ghostflare/blob/83f47c563bac72313ad1c29aec7041594dbf7132/apps/worker/src/source/comments.js#L960-L1033) in a disposable checkout. Both desktop cases failed at “Moderator controls on a hidden question”. The owner saw a placeholder with no menu. The original staff lookup retained hidden bodies only for replies, and only a row with a parent could regain moderator controls.

The [Worker](../../apps/worker/src/source/comments.js) now includes hidden top-level bodies in the same staff lookup on a plain visit. On the initial page, a hidden row with visible descendants can regain controls after the moderator role check. The row must still be attached. On comment links the body stays redacted until Show. There is no change to public data, role checks, staff endpoints or storage.

Independent code review found no blocker for these paths. The review identified [hidden questions without replies](#hidden-questions-without-replies) as a distinct case. Concurrent edits remain separate because Ghost replaces the entire question on Show and the Worker retains the displayed replies.

## Reproduce

Use the [reference setup](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#return-to-a-hidden-question-on-source). The two local Ghost 6.85.0 runs use SQLite with packaged Comments UI 1.6.0 and then a separate build from the pin. Use local D1 for the Worker.

For the adjacent comparisons, use the [five groups](G15d-view-on-post.md#reproduce) and add this command for each site outside the inner loop. Complete each Ghost file before running it on the Worker. The filter excludes only the two focused cases.

```powershell
pnpm parity test/view-on-post.test.ts test/source-moderation.test.ts test/view-in-admin.test.ts -t "^(?!.*Return to a hidden question)" --reporter=verbose
```

Use the [content, database, inventory, manifest and release audit checks](G15d-comment-sorting.md#reproduce) and the [serial Worker checks with preview warm-up](G05f-read-more.md#worker-preview-startup).

## Visual and inventory review

The independent visual reviewer compared 90 matched scenes across 270 captures in the two ignored folders in the [reproduction steps](../../packages/parity/README.md#return-to-a-hidden-question-on-source). The reviewer used reduced contact sheets for all scenes and closer views of 16. Counts, question state, bylines, links, nested response, notice and restored text agreed at that scale.

- In `show-question-plain/`, compare `owner-plain` with `guest-revisited` and both subscriber visits. In `show-question-link/`, compare `owner-fragment`, `owner-restored`, `owner-highlight` and `owner-reload`. The highlight captures allow animations and show different stages of the fade.
- Both Ghost clients clip the right edge of the phone menu. The Worker fits the menu into the viewport. The linked `owner-fragment-menu` captures also differ in vertical position. The comparison centers the discussion for screenshots and does not establish exact scroll offsets.
- **Pin comment** appears black in both Ghost clients and gray on the Worker. The Worker disables this item. No pin was attempted. For published questions the packaged client omits **Copy link** while pinned Ghost and the Worker include it. All three omit it while hidden.
- The review did not measure fine typography or establish full keyboard order. The browser checks verify the link destinations, menu actions and requests separately.

Independent inventory review confirmed 12 new port operations on 12 distinct pinned paths, seven in Comments UI and five in Ghost. Removing just the #193 additions recovered the entire previous manifest. The cases extend the existing comparison file under the original G15d proposal.

## Verification and limits

- Pinned Ghost and the Worker each detected 36 deliberate changes, nine per path at each width. The checks substitute a stale count, dim both replies, invert the hidden body and notice observations, remove the two reply IDs from the Show observation and alter the notice and highlight after Show and reload. Both paths passed on all three clients with the original observations.
- The first packaged run sampled the plain reload during the row fade-in at both widths. The comparison now waits for all three bodies to reach full opacity before checking the settled plain reload. The linked case still waits for the highlight to appear and fade. No timeout or tolerance changed.
- Across 40 files, both sites passed the two new cases and 98 adjacent cases. Eight additional Worker cases passed. The observations on [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [a late page during sorting](G15d-pending-sort.md#late-page-decision) and [an unsaved edit](G15d-reply-draft.md#draft-loss-decision) still document differences awaiting maintainer decisions.
- Pin verification, reference startup, smoke and shutdown, both frozen installs and builds, typecheck, lint and formatting passed. The client tools warned about pnpm settings, the Node range for i18next-parser and Vite configuration. Vite reported large Worker chunks.
- The 25 content observations matched. All 193 database tests and 130 Worker tests passed. The unconfigured preview passed with a warm-up allowance, in isolation at the default timeout and in the serial suite at the default timeout.
- Inventory and manifest checks verified 10,202 paths in 69 groups with six pending decisions. All 320 migration tests passed. The historical release audit retained 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 1,082 operations and 122 comparison files.

The comparison covers a staff-only owner, two free subscribers and a guest on fresh local publications. Failed reads after Show, simultaneous changes, other roles, staff also signed in as a subscriber, sorting, off-page replies, hosted invalidation and notifications remain separate. No exception was approved. [Release readiness](../sessions/phase-9.md) remains blocked.

## Hidden questions without replies

The pinned [staff tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L235-L252) use a hidden comment alongside a published one. Another [mocked discussion](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L301-L312) has just one comment, hidden. The [Worker’s public query](../../packages/database/src/comments.ts) omits a hidden question without visible descendants. On a plain article the [current client](../../apps/worker/src/source/comments.js) can only restore controls on an existing row. In an empty discussion no row starts the staff lookup.

Check both cases on the running clients. Use the owner signed in only to Admin, two free subscribers and public articles under All members. Hide one published question on Source, return to the plain article, use Show if offered and reload. Compare the staff reads and writes, byline, status, controls, count, empty state or remaining order, reader views and posting permissions. Keep comment links, hidden replies, sorting, pinning and concurrent changes separate.

## Pinning a published question

Ghost’s [menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx#L74-L98) dispatches [pinComment and unpinComment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L259-L288) and refreshes the selected order. The Worker’s Source menu disables these actions. The [API comparison](../../packages/parity/test/comments-api.test.ts) checks that a pin outranks a newer comment. A separate browser case should add a newer question and compare Pin and Unpin on the older published question, the order in Best, labels, both replies, fresh reader views, reloads, the report and permissions. Leave hidden pins and multiple pins separate.

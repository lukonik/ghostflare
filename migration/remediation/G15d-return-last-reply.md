# Returning to a hidden last reply on Source

[Phase 8.5 · #200](https://github.com/lukonik/ghostflare/issues/200) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #133, #135, #137, #138, #139, #140, #141, #142, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188, #189, #190, #191, #192, #193, #195, #196, #197, #198 and #199.

**The owner can reopen the article and restore the last reply.** After Hide, the original Worker showed the owner only the question and answer on a plain return. There was no menu for restoring “Thank you.” Both Ghost clients showed the dimmed reply below the answer and offered **Show comment**.

## Expected and observed

[Batch 154](https://github.com/lukonik/ghostflare/blob/c2fbf0bc3d7987a2259b1a2ae884d44068596338/migration/sessions/phase-8.5.md#resume) assigned the [missing staff row](G15d-sort-hidden-pin.md#returning-to-a-hidden-last-reply). The [browser comparison](../../packages/parity/test/source-moderation.test.ts) ran first on the packaged Comments UI and then on the client built from the pinned source, both on local Ghost 6.85.0 with SQLite. The Worker used local D1.

At 1280 × 800 and 390 × 844 two free subscribers opened a public Source article under **All members**. Ferry Passenger asked “Which pier?” and reported Harbor Reader’s two-link answer once. Ferry Passenger replied “Thank you.” to that answer. The owner shared the questioner’s synthetic address, signed in only to Admin and used **View on post** from the answer thread. The owner activated Hide and Show by pointer on desktop and with Enter on the phone. All mail stayed local.

| Step | Owner on both Ghost clients and the corrected Worker | Guest and both subscribers on fresh visits | Visible count |
| --- | --- | --- | --- |
| Open the response | Highlight on “Thank you.”, then the usual actions and Hide comment | All three messages | 3 |
| Hide in the original tab | Dimmed response and Show comment | Only the question and answer | 2 |
| Reopen without a fragment | Same dimmed response, byline, timestamp link and menu. No highlight or unavailable notice | No row or placeholder for the response | 2 |
| Choose Show and reload | All three messages, actions and Hide comment. No highlight or notice | All three messages after Show | 3 |

Only the hidden response dimmed to 30% opacity. **Hidden for members** and the menu remained. The menu contained **View in admin** and **Show comment**. Both links labelled “the route” kept their destinations `/maps/` and `/updates/`. The response retained the question as its parent and the answer as its reply target. Both subscribers kept their editors and permission to comment. Neither the guest nor the owner had a member editor. The original report, reporter and queue entry survived.

## Requests and correction

- Hide sent one Admin PUT for the response with status `hidden`. Show sent one PUT with status `published` and a GET for the same response. Each returned 200. Both writes named the post discussion, the question’s replies and the response detail in `X-Cache-Invalidate`.
- The owner’s plain return and restored reload each made a role lookup, a public count read and public and staff reads of the first Best page. Both lists requested page 1, limit 20 and `count__net_score desc, created_at desc`. The test compares public query parameters independently of their order. While hidden, only the staff list included both replies. After Show both lists did.
- The public question had one reply while hidden. The answer had no direct replies. Direct public detail for the hidden response returned 200 with null HTML. The hidden words were absent from the article and public results. All three reader sessions received 403 for attempted moderation and for the staff discussion read on return.

Ghost’s [model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L236-L257) omits hidden replies from public lists unless they lead to visible descendants. The [staff lookup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L179-L204) replaces the initial list on a plain visit. The [visibility rules](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L127-L159) and [moderation actions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L174-L257) control the row and count. See the [reader API tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members-comments/comments.test.js#L1067-L1147) and [staff reply test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L274-L299).

The [original Worker](https://github.com/lukonik/ghostflare/blob/c2fbf0bc3d7987a2259b1a2ae884d44068596338/apps/worker/src/source/comments.js#L962-L991) could fill a hidden answer’s placeholder by ID in [#190](G15d-revisit-answer.md). This last reply had no public row to fill. The [Source client](../../apps/worker/src/source/comments.js) now also takes the staff rows when a reply is hidden. It keeps the existing moderator check, complete first-page and navigation guards, projects only display fields and uses the public count. The reader API and D1 queries did not change.

## Reproduce

Use the [reference setup](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#return-to-a-hidden-last-reply-on-source). Each publication supplies its own origin, IDs and timestamps. To see the original failure use the new test with a disposable Worker built at [c2fbf0b](https://github.com/lukonik/ghostflare/commit/c2fbf0bc3d7987a2259b1a2ae884d44068596338). At 1280 pixels **Moderator controls on a hidden response** finds two rows and misses the final menu.

Repeat the [five adjacent groups](G15d-view-on-post.md#reproduce) with the pinned client. For the [sixth group](G15d-hidden-pin.md#reproduce), run both commands below inside the site loop, first on Ghost and then on the Worker.

```powershell
pnpm parity test/view-on-post.test.ts test/view-in-admin.test.ts test/hidden-questions.test.ts test/pin-question.test.ts --reporter=verbose
pnpm parity test/source-moderation.test.ts --reporter=verbose
```

An initial PowerShell invocation expanded a single filename into individual characters. We stopped that run, removed its disposable publication and excluded it from the totals. Passing the filename directly selects the intended file. Use the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce) and the [preview warm-up and serial Worker tests](G05f-read-more.md#worker-preview-startup).

## Review and checks

Independent code review found no blocker in the staff lookup, field projection or preservation of the earlier comparisons. Review prompted separate checks on the owner’s public list, count and role lookup for each navigation. The comparison also checks that Show cannot supply a read expected from the reload. It does not enumerate all browser traffic on reader visits.

Pinned Ghost and the Worker each detected 14 deliberate differences. At each width the comparison rejected the wrong count after Hide, a false notice and missing response on return, and a false highlight and notice both after Show and on reload. Both restored runs passed. All 132 captures from the restored comparisons and the packaged run matched the reviewed copies byte for byte.

Independent visual review covered 44 matched scenes across 132 captures. Visibility, nesting, dimming and counts agreed. The [existing placement differences](G15d-source-moderation.md#correction-and-review) remain. At 390 pixels both Ghost clients clipped the right edge of the menu in `owner-plain-menu`, `menu-before`, `menu-hidden`, `menu-restored` and `menu-reload`. The Worker placed it farther left over the thread. In `menu-hidden-1280` the Worker footer began about 47 pixels lower. Packaged Ghost omitted Copy link on the published reply. Pinned Ghost and the Worker offered it. The captures do not establish full keyboard order or screen reader behavior.

Independent inventory review verified six Comments UI operations and six Ghost operations on 12 distinct pinned paths. Eleven are ports. The Worker replaces Ghost’s frame messages with same-origin staff requests. Removing the #200 records reproduced the previous manifest exactly. Repeat generation verified 10,202 paths in 69 groups with six decisions pending. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,165 operations and 124 files.

The pin check, reference startup, smoke check and shutdown, both frozen installs and builds, typecheck, lint and formatting passed. The pinned build reported pnpm settings, the Node range for i18next-parser and a Vite configuration warning. The Worker build warned about large chunks. The unconfigured preview passed after warm-up at the default timeout and in the serial suite. All 25 content comparisons, 193 database tests, 130 Worker tests and 334 migration tests passed.

Across 42 files, all 108 shared cases passed on each site and eight additional cases passed on the Worker. The comparisons still record differences for [#131 whitespace refusal](G15d-first-comment.md#whitespace-refusal), [#155 late Best pages](G15d-pending-sort.md#late-page-decision) and [#169 unsaved replies](G15d-reply-draft.md#draft-loss-decision). Each needs a maintainer decision.

## Reloading the hidden reply link

[The pinned client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L179-L204) keeps the public discussion when the visit begins with a comment fragment. Its [target check](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L237-L249) accepts only published comments. In [#190](G15d-revisit-answer.md) a visible descendant kept the hidden answer’s row in the public thread. The last reply here has no descendants. Its absence could leave the returning owner without a menu on a direct link.

Use this discussion and reload the hidden response link as the owner. Compare the notice, highlight, visible rows, count, actions, requests and links with the plain visit. Restore from the plain article and reload the link again. Recheck fresh reader views, relationships, report and permissions. This link case still needs a paired comparison.

Other hidden replies, simultaneous staff and member sign-in, pagination, sorting, concurrent changes, failures, hosted invalidation and notification delivery remain separate. No new exception. [Release readiness](../sessions/phase-9.md) remains blocked.

# Reloading the link to a hidden last reply on Source

[Phase 8.5 · #201](https://github.com/lukonik/ghostflare/issues/201) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #133, #135, #137, #138, #139, #140, #141, #142, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188, #189, #190, #191, #192, #193, #195, #196, #197, #198, #199 and #200.

**The owner can restore the reply from the plain article.** Reloading the hidden reply’s direct link shows “The linked comment is no longer available.” Even the owner has no menu for that reply. After Show in a second tab, reloading the original link highlights “Thank you.” again. Both local Ghost clients and the Worker already agreed on this behavior. Only the comparison and its documentation and evidence changed.

## Expected and observed

[Batch 155](https://github.com/lukonik/ghostflare/blob/d18ac45130f835f22bf1da081157972c046a259d/migration/sessions/phase-8.5.md#resume) assigned the [direct link left open by #200](G15d-return-last-reply.md#reloading-the-hidden-reply-link). The [browser comparison](../../packages/parity/test/source-moderation.test.ts) ran first on Ghost 6.85.0 with SQLite, using the packaged Comments UI and then the client built from the pin. The Worker used local D1. Each site supplied its own origin, IDs and timestamps. All mail stayed local.

At 1280 × 800 and 390 × 844 two free subscribers used public Source articles under **All members**. Ferry Passenger asked “Which pier?” and replied “Thank you.” to Harbor Reader’s answer. Ferry Passenger then reported the answer once. The answer contained two links labelled “the route”. The last reply had no descendants. The owner shared the questioner’s synthetic address and signed in only to Admin.

| Owner action | Both Ghost clients and the Worker | Count |
| --- | --- | --- |
| Choose View on post for the last reply | The reply alone is highlighted briefly. Its menu offers Hide comment. | 3 |
| Hide the reply on Source | The reply dims and keeps its menu and Hidden for members label. | 2 |
| Reload that tab with the original fragment | The notice appears. Only the question and answer have rows and menus. No highlight, placeholder or reply link remains in the thread. | 2 |
| Open the article without a fragment in another tab | No notice or highlight. The reply is back at 30% opacity under the answer. Its menu offers View in admin and Show comment. | 2 |
| Choose Show in the plain tab | The response returns to full opacity with the usual actions. No notice or highlight. | 3 |
| Reload the first tab again | The address still ends with the same reply ID. The notice clears. Only “Thank you.” is highlighted, then its mark disappears. Its menu offers Hide comment. | 3 |

The owner used a pointer on desktop and Enter on the phone for Hide and Show. Both links kept their destinations `/maps/` and `/updates/`. In separate fresh visits the guest and both subscribers saw just the question and answer while the response was hidden. The direct link showed them the same notice. After Show it highlighted the restored response for all three. The guest and staff owner had no member editor. Both subscribers kept their editors, actions and stored permission to comment. The report, reporter and queue entry remained intact.

## Requests and visibility

- The owner’s two direct reloads and plain visit each read the public count, public first page, staff role and staff first page. Both lists requested page 1, limit 20 and `count__net_score desc, created_at desc`. The comparison checks public query parameters independently of their order. It does not require a particular order among the public requests.
- Only the direct reloads fetched the public response detail by ID without query parameters. Both returned 200. While hidden, the detail had null HTML, the public list omitted the last reply and the staff list included it. The hidden words did not appear in public results or the article response. After Show both lists and the detail included the reply. It retained the question as parent and the answer as reply target.
- Hide and Show each sent one Admin PUT for the response. Show also fetched its staff detail. All returned 200. Both writes named the post discussion, question replies and response detail in `X-Cache-Invalidate`. Attempts by the guest and either subscriber to moderate or browse the staff list returned 403.

The [public query](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L236-L257) omits a hidden reply without visible descendants. Ghost’s [target lookup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L237-L249) accepts only published comments. On a direct visit [initAdminAuth](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L179-L204) keeps the public rows after reading the staff list. A plain visit uses the staff list. See the [missing link test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/permalink.test.ts#L230-L268) and [staff moderation test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L274-L299). The [Worker](../../apps/worker/src/source/comments.js) already keeps the public rows when an initial comment ID is present. The [#200 change](G15d-return-last-reply.md#requests-and-correction) supplies the missing staff row on the plain visit.

## Reproduce

Use the [reference setup](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#reload-a-hidden-last-reply-link-on-source). For adjacent comparisons run the [five groups](G15d-view-on-post.md#reproduce) and [two remaining commands](G15d-return-last-reply.md#reproduce) with the pinned bundle, each on Ghost before the Worker. Run the [content, database, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [preview warm-up and serial Worker tests](G05f-read-more.md#worker-preview-startup).

The first packaged run stopped because Playwright rejected a second page created directly on the fixture’s single-page context. The comparison now uses the existing window-opening approach in the owner’s session. The rerun passed. We then added fresh reader link visits and repeated both baselines and the Worker comparison.

## Review and checks

Pinned Ghost and the Worker each rejected 18 deliberate changes, nine at each width. The test changed the hidden count, inverted the notice and substituted the wrong message list on each hidden visit, then altered the highlight and notice after Show and on reload. Both ordinary runs passed after restoration.

Independent code review found no blocker. The test checks the owner’s navigation requests and each reader’s API results and browser view. It does not inventory all reader traffic or post another reply. Permission checks use the member fields and available controls.

### Position and visual review

The visual reviewer compared 50 matching scenes across 150 captures. The first `owner-fragment-1280` screenshot caught the Worker before its notice reached the viewport. The centered `owner-fragment-rows` capture showed matching content but could not establish where the first reload landed. The first `owner-highlight` screenshots also caught the Ghost rows fading in.

We measured the untouched landing before centering the discussion for the second screenshot. The [tall article check](G15d-unavailable-comment.md#position-and-review) passed on desktop but failed by 13.42 pixels on packaged Ghost at 390 pixels. On this short article the phone reached the top of the page. Both Ghost clients and the Worker gave the same settled notice positions, measured in CSS pixels from the top of the viewport.

| Viewport | Page scroll | Discussion top | Notice top | Restored reply midpoint on Ghost | Restored reply midpoint on Worker |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1280 × 800 | 90 | 323.67 | 387.67 | 402.55 | 402.55 |
| 390 × 844 | 0 | 332.58 | 393.58 | 426.95 | 427.95 |

The diagnostic measurements allowed 1.3 seconds for the notice and 800 ms after the rows reached full opacity for the highlight. The final comparison waits until the 152-pixel loading area is centered within one pixel on desktop or the phone reaches the top of the page. It checks all four edges of the notice against the viewport. After Show it waits for full opacity, checks the restored reply within six pixels of center and verifies the mark is still present before capture. It does not compare the duration of the animations.

The reviewer rechecked 30 final captures across five scene names at both widths, including all 18 images that changed. The owner’s notice and fully opaque highlighted response agreed. The reader views showed the same three messages and highlight after Show. The following differences remain open.

- The reader captures center the discussion manually after checking the link. In `guest-restored-390` the Worker heading sits about 40 pixels lower. These reader captures cannot establish the original landing position. The desktop Worker footer also begins lower in `menu-hidden-1280`.
- Both Ghost clients clip the right side of the phone menu. The Worker shifts the menu left over the thread. Compare `owner-plain-menu-390` and `menu-before-390`. Packaged Ghost omits Copy link on the published reply. Pinned Ghost and the Worker include it. The screenshots do not establish keyboard order or screen reader behavior.

### Inventory

Independent review verified seven Comments UI operations and six Ghost operations on 13 distinct pinned paths. Twelve are ports. The Worker replaces the frame message handler with same-origin staff requests. Removing the #201 additions reproduced the previous manifest exactly. Regeneration verified 10,202 paths in 69 groups with six decisions pending. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,178 operations and 124 files.

The reference pin, startup, smoke check and shutdown, both frozen installs and builds, typecheck, lint and formatting passed. The pinned client toolchain warned about pnpm settings, the Node range of i18next-parser and Vite configuration. Vite reported large Worker chunks. All 25 content comparisons, 193 database tests, 130 Worker tests and 336 migration tests passed. The unconfigured Worker preview passed after warm-up at its default timeout and in the serial suite.

Across 42 files, all 109 shared browser cases passed on each site. The Worker also passed eight additional cases. The focused runs repeated the new case with the final position checks. The comparisons retain the unresolved outcomes for [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [the late Best page](G15d-pending-sort.md#late-page-decision) and [the unsaved edit](G15d-reply-draft.md#draft-loss-decision). These still need maintainer decisions.

## Links to hidden questions without replies

[#194](G15d-hidden-questions.md) covered plain visits to a hidden question with no replies, alone or beside a newer published question. [#139](G15d-unavailable-comment.md) covered reader links with another question present. Neither checked the staff owner’s direct link to the only hidden question. The [root filter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L126-L160) can leave an empty public discussion. Ghost’s [invitation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/cta-box.tsx#L12-L24) depends on the count.

Check both #194 discussions. Compare the owner’s direct reload with the plain article and restore from the plain tab. Revisit the same link as owner, guest and both subscribers. Check the notice, highlight, empty state or remaining order, invitation, menus, count, requests and posting permissions. Keep the case with only hidden replies separate.

Other moderation, concurrent changes, simultaneous staff and member sign-in, sorting, pagination, hosted invalidation and notification delivery remain separate. No exception was approved. [Release readiness](../sessions/phase-9.md) remains blocked.

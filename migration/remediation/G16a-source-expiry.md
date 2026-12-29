# Expired direct sign-in on Source

[Phase 8.5 · #242](https://github.com/lukonik/ghostflare/issues/242) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 23 · Requires #10, #31, #212, #215, #228, #240 and #241.

**The reader stays signed out after entering an expired code.** Source now explains the failure and offers another sign-in. Close removes the warning and leaves `?errorCode=TOKEN_EXPIRED` in the address. Only a new request followed by a valid code restores this subscriber.

[Batch 196](https://github.com/lukonik/ghostflare/blob/d547c6b78cb707fe4762ce498156e3926cc2eb75/migration/sessions/phase-8.5.md#resume) assigned [this comparison](G16a-source-welcome.md#expired-direct-sign-in) after the [mailbox repair](G16a-mailbox.md). A direct request starts in a fresh document at `/#/portal/signin`. [Requests from Account Home](G16a-code-expiry.md#results) have a different destination and open a sign-in form on expiry.

## Results

At 1280 × 800 and 390 × 844 the packaged and source-built Portal clients on Ghost 6.85.0 and the corrected Worker gave these results. Each [visit](../../packages/parity/test/source-expiry.test.ts) starts with a separate owner and an unnamed free subscriber receiving Sunday digest alone.

| Reader action | Observed result |
| --- | --- |
| Sign out and request a code | A 201 response and one sign-in message. The subscriber remains a guest. |
| Enter the unused code for the first time after 25 hours | One verification POST returns 200. One GET to `/members/` returns 302 without Set-Cookie. The homepage opens with only `action=signin`, `errorCode=TOKEN_EXPIRED` and `success=false`. No fragment or open form. Both reader endpoints return 204. |
| Wait four seconds after the notice settles | The warning and all three flags remain. A red warning mark precedes “Could not sign in. Login link expired.” The underlined **Click here to retry** points to the clean sign-in fragment. Navigation still offers Sign in and Subscribe. |
| Use Close, then reload | The browser drops action and success in place without another navigation or history entry. Reload returns 200 with the remaining error code, no warning, no form and the same guest links. No second message. |
| On a separate visit, click the retry link | The guest sees an editable, empty email field without the warning or a code entry. The form opens at `/#/portal/signin` on Ghost and `/members/portal/#/portal/signin` on the Worker. |
| Request a new code, then enter it once | A second 201 gives a fresh reference and one new message. Verification and exchange again return 200 and 302. Source opens at `/?action=signin&success=true` with **Welcome back!** and returns to `/` after the notice disappears. |
| Open Account and Manage | The same reader sees the original address, Sign out and Sunday digest selected. The default newsletter remains off. Account is under Menu on the phone. |

The [shared setup](../../packages/parity/direct-signin.ts) checks the verified member identity, newsletter, comment notifications, delivery status, free status and lack of subscriptions. Admin retains the same ID, UUID and address. The owner keeps staff access and no reader session. The reader receives 403 on the staff lookup. Both local inboxes retain the initial mail and only the requested sign-in messages. The only browser writes after setup are the send and verification for each attempt.

### Profile reads

These counts cover top-level requests for `/` and browser GETs to `/members/api/member/`. The independent API checks use the browser context's request client and are counted separately.

| Step | Homepage loads so far | Ghost profile statuses so far | Worker profile statuses so far |
| --- | --- | --- | --- |
| Warning, including after Close | 2 | 204, 204 | 204 |
| Reload after Close | 3 | 204, 204, 204 | 204 |
| Retry form on a separate visit | 3 | 204, 204, 204 | 204, 204 |
| Welcome dismissed after recovery | 4 | 204, 204, 204, 200, 200 | 204, 204 |
| Account and Manage | 4 | 204, 204, 204, 200, 200 | 204, 204, 200 |

The initial test expected four reads on the Close path. Both Ghost clients made three at both widths. Portal [requests a refresh](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/notification.jsx#L280-L297), but [refreshMemberData](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L924-L945) reads only when a member exists. The comparison now checks the guest sequence before and after reload. The [successful direct sign-in](../../packages/parity/test/source-welcome.test.ts) still requires four reads on Ghost through reload. The Worker renders membership in the document and reads the profile in standalone Portal.

## Implementation

The [previous Worker](https://github.com/lukonik/ghostflare/commit/d547c6b78cb707fe4762ce498156e3926cc2eb75) reached the expected guest destination on all four visits but never showed the warning. The [expiry check and private redirect](G16a-code-expiry.md#where-expiry-is-checked) already handled this case. No authentication or storage code changed.

- Ghost [disables automatic dismissal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/notifications.ts#L45-L63) on failure. [NotificationText](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/notification.jsx#L60-L68) uses the [site sign-in link](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/helpers.js#L32-L37). [URL cleanup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/notifications.ts#L99-L113) preserves unlisted parameters. See the [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/unit/notifications.test.ts#L75-L100).
- [Source](../../apps/worker/src/source/source.js) shows this warning only to a guest on the homepage with memberships enabled, no fragment and the failed sign-in result with TOKEN_EXPIRED. The retry link is fixed. Closing keeps the error code and replaces the current history entry. A successful welcome still needs the signed-in Account link. [Rendering](../../apps/worker/src/source/index.ts) includes [notice styles](../../apps/worker/src/members/email-notice.css) on eligible guest homepages. The cached document contains no reader-specific warning text from the query.

## Reproduce

Use the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md) checks. Follow [the four visits](../../packages/parity/README.md#recover-from-an-expired-direct-sign-in) in changed and normal modes. Use separate fresh Ghost publications with SQLite, Source 1.7.7 and Portal 2.72.0, then local D1. Run the two Ghost clients separately on shared ports. Only the [disposable Ghost](../../packages/parity/ghost-clock.cjs) or [Worker clock](../../packages/parity/member-clock.mjs) advances, after the [helper](../../packages/parity/portal-code.ts) reads the original code. Retry stays at that time. Keep messages, codes, credentials, links, signed responses, logs and captures private.

For the original failure, export `d547c6b` in a disposable directory, add `packages/parity/direct-signin.ts` and `packages/parity/test/source-expiry.test.ts`, install with the frozen lockfile and build. With `PARITY_WORKER=1`, run `pnpm parity test/source-expiry.test.ts --reporter=verbose`. The warning wait should fail on all four visits.

Repeat the [mailbox cases](../../packages/parity/README.md#check-the-local-mailbox), [welcome](../../packages/parity/README.md#check-the-welcome-after-direct-sign-in) in both modes, and the [adjacent groups](G16a-mailbox.md#reproduce-the-comparisons) in normal mode. Include the staff invitation, session and role cases. Repeat the [content and inventory checks](G16a-single-retry.md#reproduce) and [serial preview checks](G05f-read-more.md#worker-preview-startup).

## Verification and review

Both Ghost clients and the corrected Worker detected 25 deliberate differences in each Close visit and 35 in each retry visit. The 120 assertion labels matched across clients, including the repeated code and inbox checks. All four restored visits passed per client. The direct welcome comparison detected the same 100 altered observations per client and passed all four visits. The ten local mailbox tests passed.

Matched 141 shared cases in 42 files on packaged Ghost and the Worker, plus 10 Worker cases. All 80 cases in 13 files with source-built Portal passed on both other clients. The totals count passing cases once by file and test name across attempts. They exclude changed mode and fixture tests. Both delivery recovery paths and the four Worker reader changes passed. The earlier mobile expiry, newsletter progress, signup and confirmation failures did not recur. The discussion cases retain the open outcomes on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision).

In an additional disposable Chrome document at both widths with reduced motion, the Source script kept the expired warning visible past four seconds without animation. Close preserved an unrelated query parameter and the error code. The warning stayed absent with memberships disabled, an existing member, a fragment, a different path, a missing error code, a guest success flag, an error code alone and a guest email change. These were separate script checks.

The reference pin, startup, smoke check and shutdown passed. Frozen installs and builds passed for the workspace and both pinned clients. Vite warned about large chunks. The isolated upstream builds reported workspace setting and configuration loader warnings. Type checking, lint, formatting, 25 content observations and all 196 database tests passed.

The unconfigured preview took 11.25 seconds for the isolated run with a diagnostic allowance. With other groups running, the preview exceeded five seconds both alone and in the first serial suite. The other 171 tests passed. After applying the [offline settings and warm compile cache](G05f-read-more.md#worker-preview-startup), the diagnostic preview test took 3.754 seconds. The default check passed in 2.790 seconds alone and 2.937 seconds in the full suite. All 172 Worker tests passed, including the account switch and address reassignment safeguards. Keep startup variability open. No repository timeout changed.

Independent inventory review confirmed five ports and three replacements. Removing #242 in memory reproduced the previous manifest exactly. Two generations gave identical bytes with 10,202 paths, 69 groups, six pending decisions and 1,918 operations. All 395 migration checks passed. The historical audit retains 359 operations, 37 scenarios, 66 comparison files and 95 proposals. Remediation adds 1,559 operations and 146 comparison files.

Independent code review checked the guest and member guards, the fixed retry destination, profile behavior and the shared fixture. It found that a redundant profile read after retry could escape detection. The revised comparison checks cumulative counts at the retry form, after recovery and in Account Home. Independent reinspection confirmed those checks on all three clients.

### Visual comparison

Independent review compared 16 matched sets of three private images. Both widths and both paths show the same warning copy, red icon, dismiss control and retry emphasis. The card is 74 pixels tall and sits 12 pixels from the top and right. It is 380 pixels wide on desktop and 366 on the phone. The Close target is 32 pixels square. The recovery welcome also matches. Samples from the separate direct welcome visits retained the same appearance.

The [known form and account differences](G16a-code-expiry.md#visual-review) remain visible. Desktop Ghost shows blurred Source behind Portal and a credit. The Worker has a mostly blank backdrop with links at the upper left. On the phone the retry form has a longer email label, different placeholder and different spacing. Account typography and spacing differ. The Worker shades the Comments row gray. The two Ghost clients also differ slightly in switch placement. The [phone menu offset](G16a-source-welcome.md#review) recurred after Close and reload. Static images cannot establish focus, timing or spoken feedback.

The comparison covers first entry of a retained, unused code. [Cleanup before first use](G16a-email-expiry.md#cleanup-limit), precise boundary timing, replay, concurrent changes, named greetings, other notifications, billing and actual mail delivery remain separate. No new exception.

## Initial support visibility

One packaged Ghost visit failed **Initial support visibility** in `Single newsletter help / disabled-1280`. This is the ordinary newsletter help page with delivery disabled. The same observation failed [last batch on the other Ghost client](G16a-mailbox.md#initial-support-visibility). All 24 delivery visits and seven other help visits passed. The unchanged packaged visit passed with `pnpm parity test/newsletter-help.test.ts -t "Single newsletter help / disabled-1280" --reporter=verbose`. Repeating the full file passed all eight visits. The direct screenshots of that desktop case matched byte for byte across the three runs. The [screenshot](../../packages/parity/test/newsletter-help.test.ts#L106-L120) disables animations after the measurement.

Specialist and architectural review traced both routes through the [large popup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/popup-modal.jsx#L234-L274). The [entrance animation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/frame.styles.ts#L344-L452) can shift the panel down 30 pixels. The [current check](../../packages/parity/test/newsletter-help.test.ts#L282-L318) waits for fonts, then tests the four viewport edges once. A missing rectangle also fails. Neither failure captured the rectangle, transform or scroll position at that moment. The cause remains open. The visibility requirement is unchanged.

## Next comparison

Under [G16a](../audit/follow-ups.md#g16--account-and-subscription-screens), after #10, #31, #229, #238, #239, #241 and #242, isolate the repeated support visibility failure in the local browser comparison. Keep the original focus sample and four viewport bounds. Inspect the direct newsletter help route with and without disabled delivery, including the failing desktop case on both Ghost clients. Record whether the box exists, its edges, the viewport, frame offset, popup transform, animation state and wrapper scroll before any input. Compare with the same measurements after the finite entrance animation. Preserve the evidence for any discrepancy. At 800 pixels high a 30-pixel downward shift alone can clip the bottom only if its settled bottom edge is greater than 770 and no more than 800 pixels from the top.

If a controlled reproduction shows a timing problem, wait for the responsible transition before measuring and keep the same strict bounds in both modes. Check that a missing link or persistent clipping still fails. Avoid waiting for the assertion itself to become true. Keep initial focus, reading width, titles, link order, dismissal and the distinct disabled-email explanation checks. Recheck the eight [help visits](../../packages/parity/README.md#open-newsletter-help-directly) in changed and normal modes at both widths on both Ghost clients before the Worker. Preserve the [phone dismissal decision](G16a-disabled-help.md#phone-dismissal).

Keep named direct greetings for a separate comparison. Ghost [derives the first name](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/utils.js#L30-L41) and [uses it in the welcome](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/notification.jsx#L49-L60). The [Worker profile](../../apps/worker/src/members/preferences.ts#L138-L144) supplies a first name while Source currently uses the unnamed greeting. The [Account Home label](G16a-email-name.md#account-home-label) is a separate decision. Leave #45 open.

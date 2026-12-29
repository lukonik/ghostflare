# Why has my email been disabled?

[Phase 8.5 · #239](https://github.com/lukonik/ghostflare/issues/239) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 23 · Requires #10, #19, #31, #34, #35, #108, #208–212, #219, #221, #223 and #228–238.

**Subscribers can read the explanation even when delivery is working.** The page explains spam complaints and permanent bounces. It offers contact with support. Only [Emails → Manage](G16a-email-disabled.md) offers to re-enable delivery on the tested account.

[Batch 193](https://github.com/lukonik/ghostflare/blob/9999d0d5eafbd266d468ca298cc5b84c58390ebc/migration/sessions/phase-8.5.md#resume) assigned [the direct link](G16a-direct-help.md#disabled-email-help). The [comparison](../../packages/parity/test/newsletter-help.test.ts) uses separate publications with one active newsletter, comments off, a free subscriber, an independent owner and two local inboxes. No delivery provider or provider record is present. Half the visits set only the local disabled flag after signup.

## Reader actions

| Action | Ghost 6.85.0 and the corrected Worker |
| --- | --- |
| Load `/#/portal/account/newsletters/disabled` in a fresh document | The fragment stays. The heading asks why email was disabled. The page describes automatic suppression after a spam complaint, handling a mistaken report, temporary and permanent failures and checking the saved address. Its instructions refer to a previous screen even on a direct visit. |
| Inspect the controls | There is no Back, Close popup, settings or restoration button. **Need more help? Contact support** links to the publication's support address. **Powered by Ghost** links to Ghost. Neither link was activated. |
| Use Tab, Tab and Shift+Tab inside help | Focus moves to support, the credit and back to support. Support begins below the fold and comes fully into view at both widths. The phone credit stays below the fold until the next Tab. |
| Press Escape at 1280 pixels | The popup disappears and the fragment clears. Reopening the link in a fresh document and clicking outside the dialog gives the same result. See [phone dismissal](#phone-dismissal) for the 390-pixel visit. |
| Load Account Home in a fresh document | Both delivery states show **Subscribed** and **Not receiving emails?**. The disabled account alone shows the warning and **Manage**. |

The member profile and Admin directory agreed on the same UUID, address, free status, newsletter ID and name, enabled comment preference, empty paid subscriptions and original suppression state. The Admin ID and subscribed flag stayed fixed. The legacy profile field remained false. The signed reader identity stayed valid and the staff lookup returned 403. The owner retained staff access without a member session. The checks ran before opening the link, after Escape, after desktop backdrop dismissal and after reopening Account Home. The browser made no publication writes after setup. Neither inbox gained mail.

On dismissal the Worker remains on its standalone `/members/portal/` document. Ghost shows the original Source page underneath. The comparison checks fragment removal and then loads Account Home in a fresh document. Returning to the same Source document, other sender settings, activating either link, guest access, profile edits, actual restoration through this link, provider suppression, Admin changes and actual delivery remain separate.

## Route and controls

The [upstream link test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/portal-links.test.jsx#L420-L436) checks the heading for a free member. The [route](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/app.jsx#L1454-L1460) marks the [page](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/pages.js#L45) as direct. The [explanation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/email-suppression-faq.tsx#L10-L83) omits the entire header on direct visits. [Newsletter help](G16a-direct-help.md) keeps Close popup. The contact link uses the [calculated support address](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/helpers.js#L734-L741). For the default publication, the comparison derives the expected recipient from the local hostname.

All four original Worker visits timed out waiting for the heading. Adding the screen to Portal alone produced the same failure. [Source](../../apps/worker/src/source/source.js) checks the fragment before opening the standalone Portal document. It now forwards this fragment for a reader with an Account link, without carrying query parameters. [Portal](../../apps/worker/src/members/portal.tsx) still checks the session. The [account view](../../apps/worker/src/members/account.tsx) renders the explanation independently of the local delivery flag and uses the existing credit from the plan screen. The [native dialog](../../apps/worker/src/members/portal.tsx) accepts backdrop dismissal on this screen. The existing close action clears the fragment, as in [Portal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L70-L94).

## Phone dismissal

Both Ghost clients leave initial focus outside the popup at 390 pixels. After tabbing to support, the credit and back to support, Escape leaves the heading, support focus and fragment in place. Ghost [installs its Escape handler only on desktop](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/popup-modal.jsx#L58-L77). The Worker focuses the native dialog at both widths and Escape clears the fragment at both widths. The comparison checks each result explicitly.

**Maintainer decision pending.** Keeping native cancellation gives keyboard users a way out of the full-screen dialog. Matching the phone behavior would remove that exit. Neither layout provides a visible close control or space to tap outside the phone dialog. Touch-only dismissal, browser history, hardware Back and the exact outer-page focus sequence remain unverified. No exception has been approved.

## Reproduce

Follow the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md) checks. Run [disabled email help](../../packages/parity/README.md#open-disabled-email-help-directly) in changed and restored modes. Use Ghost 6.85.0 with SQLite, Source 1.7.7 and packaged and source-built Portal 2.72.0 separately, then the Worker on local D1. Keep credentials, messages, links, codes, signed responses, captures and logs private.

To reproduce the original failures, export `9999d0d`, add only the updated test file, install with the frozen lockfile and build. Set `PARITY_WORKER=1`. Repeat on the corrected build.

```sh
pnpm parity test/newsletter-help.test.ts -t 'Disabled email help' --reporter=verbose
```

To isolate the routing issue, build the correction with only `apps/worker/src/source/source.js` from `9999d0d` in the disposable export. To reproduce the phone layout failure, restore the corrected Source script and replace the phone rules under `dialog:has(> .member-disabled-help)` with only `padding-top: 10vmin`. Rebuild and select `-t 'Disabled email help.*390'`.

Repeat the full help file, [delivery visits](../../packages/parity/README.md#compare-account-home-with-disabled-email), [adjacent comparisons](G16a-restore-network.md#reproduce), [content and inventory checks](G16a-single-retry.md#reproduce) and [serial preview checks](G05f-read-more.md#worker-preview-startup).

## Verification

Both Ghost clients and the Worker each detected 158 deliberate differences in the new visits, 40 per desktop visit and 39 per phone visit. Desktop adds a second dismissal and the subsequent API and mailbox checks. The phone comparison measures the credit before and after focus. The changes affect copies of observations in memory. The browser still follows the keyboard path without activating mail or the credit.

Each client passed the four restored explanation visits and the four [existing newsletter help visits](G16a-direct-help.md). The latter detected another 268 changes per client. The earlier desktop and phone differences are recorded below.

Both Ghost clients detected 893 alterations in the [delivery comparison](../../packages/parity/test/email-disabled.test.ts) and passed all 24 restored visits. The Worker caught 900 and passed 28, including the four additional reader changes. These runs covered both the HTTP 500 and connection reset after restoration, the failed opt-out and restoration retries, and the separate Manage action.

Packaged Ghost and the Worker matched 96 adjacent cases by file and test name across 33 files. Six additional Worker cases passed. Both sites passed the separate [Content newsletter directory](../../packages/parity/test/content-newsletters.test.ts) check. The discussion results on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision) remain unchanged and need decisions.

Source-built Portal passed 40 corresponding cases across nine files. These cover sign-out and sign-in by code, the intervening name, newsletter and comment edits, opting out of all emails, signing out before confirmation, sign-out across browsers, confirmation with two browsers and email-change expiry. The [mobile expiry and newsletter progress issues](G16a-restore-refresh.md#verification), [signup failure](G16a-single-restore.md#verification) and [unsuccessful confirmation](G16a-email-pending-signout.md#verification-and-limits) did not recur. Their causes and the separate mailbox decoding observation remain open.

The Worker ran the settings, discussion and membership groups on an isolated offline frozen install with matching source and test files. The address change and conflict, signup policy, tier administration, permissions, restricted post, selected audience and Content directory checks used the checkout build before the final phone credit spacing change. The full help, delivery and nine email and session files used the corrected checkout build.

The reference pin, startup, smoke check and shutdown passed. Frozen installs, builds, type checking, lint, formatting, 25 content observations, 196 serial database tests and 172 serial Worker tests passed. The unconfigured preview took 5.679 seconds during the diagnostic warm-up. It passed at the default timeout in isolation in 3.875 seconds and in the serial suite in 3.887 seconds. [Startup timing](G05f-read-more.md#worker-preview-startup) remains variable. Upstream builds reported tool configuration warnings and an engine warning for i18next-parser. Vite reported large chunks.

All 392 migration checks passed. Repeat generation retained 10,202 pinned paths, 69 groups and six pending decisions. The historical release check preserved 359 operations, 37 scenarios, 66 comparison files and 95 proposals. Remediation adds 1,542 operations and 144 comparison files. This batch extended an existing file.

## Review

The initial desktop position check on packaged Ghost sampled the 250 ms [popup animation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/frame.styles.ts#L370-L387) at 87.72 and 106.33 pixels. The comparison now waits for the settled position. The title starts 86 pixels from the top on desktop and 39 on the phone. The reading column measures 504 and 334 pixels respectively. The title takes one line on desktop and two on the phone.

Independent code review pointed out that focusing the heading would also pass a check for a noninteractive element. The test now checks that the focused container includes the support link, or that focus remains outside on Ghost at phone width. The first Tab inside help must reach support.

Independent visual review found a three-pixel gap above the phone credit. Its focus outline touched the support border. Both Ghost clients left 94 pixels above the credit and 24 below. The added checks reproduced all three failures at both delivery settings on the Worker. The [styles](../../apps/worker/src/members/portal.css) now let the [reading area](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/global.styles.ts#L133-L186) scroll before the [separate credit](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/frame.styles.ts#L1125-L1128) enters view.

The reviewer compared 16 sets of three captures and the four phone Escape captures from the two Ghost clients. Rechecking the corrected phone images confirmed clear focus outlines, room between the links and matching first-screen visibility. On desktop, focusing support scrolls the Worker about 40 pixels less. Keep that difference, the background and [wider account layout](G16a-direct-help.md#review-and-limits) open. Independent code review also checked the Source dispatch, the unchanged session and permission checks and the earlier newsletter help paths.

Independent inventory review verified ten operations on nine distinct pinned paths. The FAQ path has separate entries for the explanation and the header. Nine operations port behavior and one replaces the popup focus and dismissal mechanism with a native dialog. Removing #239 in memory preserves the earlier assignments, operations, evidence and reviews.

## Direct sign-in on Source

The [earlier sign-in comparison](../../packages/parity/test/email-signout.test.ts#L433-L475) checks the immediate return to Source after a direct sign-in by code. It stops before the [welcome notice and later URL cleanup](G16a-code-expiry.md#limits). Portal [renders the welcome](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/notification.jsx#L49-L60) and [removes the sign-in flags](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/notification.jsx#L280-L297) on dismissal. The Worker handles the corresponding notice on Account Home. The direct Source result needs a separate comparison.

Under [G16a](../audit/follow-ups.md#g16--account-and-subscription-screens), after #10, #31, #105, #108, #212–217, #223, #225, #228 and #239, repeat the direct sign-in by code from `/#/portal/signin` at 1280 and 390 pixels. Use an unnamed free subscriber who signed out, a separate owner and local inboxes. Compare the immediate Source return, welcome text and controls, dismissal and automatic expiry on separate visits, query cleanup and a fresh reload. Check the signed identity, member and Admin reads, preferences, owner isolation, messages and requests. Run both Ghost clients first and keep the established Account Home return and expiry paths. Leave other notification types, names, request limits, replay, concurrent changes, providers, billing and actual delivery separate. Keep #45 open.

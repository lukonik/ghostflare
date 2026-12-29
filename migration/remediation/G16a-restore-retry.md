# Retrying a refused request to re-enable emails

[Phase 8.5 · #235](https://github.com/lukonik/ghostflare/issues/235) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 23 · Requires #10, #31, #34, #35, #208–212, #219, #221, #223 and #228–234.

[Batch 189](https://github.com/lukonik/ghostflare/blob/fef48dd0ba67250fc055a7e69294294507c99d85/migration/sessions/phase-8.5.md#resume) assigned [refused delivery restoration](G16a-single-retry.md#refused-delivery-restoration). The free reader has one active newsletter and the publication has comments off. Only the local disabled flag changes after signup. The owner signs in separately. The fixture has no mail provider or provider suppression record.

## What the reader sees

**After a refusal, open Emails → Manage again to retry.** Closing the error leaves delivery disabled and the subscription intact.

| Step | Expected result at 1280 and 390 pixels |
| --- | --- |
| Choose Re-enable emails | The browser intercepts the first bodyless `DELETE /members/api/member/suppression/` with a local 500 before it reaches the server. Account Home shows **Your email has failed to resubscribe, please try again** with a warning icon and close button. There is no confirmation or profile refresh. |
| Close the error on desktop or let it disappear on mobile | **Subscribed**, **Not receiving emails?**, the warning and **Manage** remain. The switch is on and enabled. The address still ends in `#/portal/account`. Dismissal sends no request to change the member. |
| Open Manage and choose Re-enable emails again | **Emails disabled** offers the same action. One bodyless DELETE reaches the publication and returns 204. The success notice appears on the explanation before a fresh profile GET completes. The GET returns 200 and the confirmation remains on Account Home. |
| Dismiss the confirmation and reopen the account | The warning and **Manage** disappear. The switch stays on and help is available. Neither notice returns. |

The member profile and Admin directory agree on the active newsletter, free status, empty paid subscriptions, enabled comment notifications, address and UUID. Suppression is true after refusal and false after retry and reopening, with null info throughout. Admin’s subscribed flag remains true and the legacy member field remains false. The signed identity and Admin ID stay the same. The member receives 403 for the staff profile. The owner keeps staff access without a member session. Neither inbox receives another message.

## Reference and correction

The pinned [member client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L417-L430) rejects the unsuccessful removal. The [action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L815-L841) asks for a closeable [error popup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/popup-notification.jsx#L94-L122). The [disabled email screen](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/email-suppressed-page.tsx#L13-L47) goes Back on refusal. Only success starts the profile refresh. The [component test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/unit/components/pages/email-suppressed-page.test.tsx#L15-L30) checks the label and action. Our browser comparison follows both attempts through [Manage](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/components/email-preferences-action.tsx#L22-L45) and the [account rows](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx#L22-L36).

Both Ghost 6.85.0 clients matched the table. On [fef48dd](https://github.com/lukonik/ghostflare/commit/fef48dd0ba67250fc055a7e69294294507c99d85), both Worker visits timed out waiting for the popup. The inline error also survived a change of reader. The [Worker](../../apps/worker/src/members/portal.tsx) now uses the timed Account Home popup for this refusal and clears it on a change of UUID or address. The 401 and 409 reloads, reader precondition, busy state, [session checks and provider guard](../../apps/worker/src/members/preferences.ts#L198-L221) stay in place. A failed refresh after a 204 and the separate preferences screen keep their previous behavior.

## Reproduce

Run the [pin and smoke checks](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [delivery comparison](../../packages/parity/README.md#retry-a-refused-request-to-re-enable-emails). Use Ghost 6.85.0 with SQLite, Source 1.7.7 and the packaged and source-built Portal 2.72.0 clients separately. Then use the Worker with local D1. Keep messages, credentials, codes, signed responses, links, logs and screenshots private.

To reproduce the initial regression, export `fef48dd` to a clean directory and copy in only the updated [comparison](../../packages/parity/test/email-disabled.test.ts). Install with the frozen lockfile, build and set `PARITY_WORKER=1`. Run the following command on that build and again on the correction.

```sh
pnpm parity test/email-disabled.test.ts -t 'single-recovery-|the delivery error' --reporter=verbose
```

Repeat the [delivery file](../../packages/parity/README.md#compare-account-home-with-disabled-email) with altered and restored observations, the [help shortcut](../../packages/parity/README.md#open-help-from-the-single-newsletter), [adjacent comparisons, content and inventory checks](G16a-single-retry.md#reproduce) and [serial Worker checks](G05f-read-more.md#worker-preview-startup). Run the Ghost clients in sequence on shared ports.

## Verification

The altered results exist only in memory. Each new visit caught 58 deliberate changes, including incorrect focus, lost help, a missing warning, an extra profile read after refusal and an incorrect delivery flag. The Worker also detected two changes on the new reader switch. The earlier delivery visits and the new pair ran separately on each Ghost client. The Worker ran the full file on the final build. The isolated build used the same three application files and matching comparison.

| Client | Altered delivery observations detected | Restored delivery visits | Help visits |
| --- | --- | --- | --- |
| Packaged Portal | 646 | 19 | 4 |
| Source-built Portal | 646 | 19 | 4 |
| Worker | 653 | 23 | 4 |

The [check for all four reader changes](../../packages/parity/test/email-disabled.test.ts) includes the earlier Re-enable action, delivery confirmation and newsletter error. The new error case first reproduced the transfer with a click. The final test activates the action with Enter to check the keyboard safeguard as well.

Across attempts, the adjacent runs matched 96 cases by file and name across 33 files on packaged Ghost and the Worker. Six additional Worker cases passed. The source-built Portal passed 30 corresponding cases across nine files. Both sites passed the separate Content newsletter directory comparison. The [signup failure](G16a-single-restore.md#verification) and [unsuccessful confirmation](G16a-email-pending-signout.md#verification-and-limits) did not recur. Their causes and the [mailbox decoding observation](../../packages/parity/staff-mail.ts#L245-L255) remain open. The comparisons preserve the distinct results on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision).

The pin, reference startup, smoke check and shutdown passed. Frozen installs, builds, type checking, lint and formatting passed. The upstream installs warned about pnpm settings and the Node engine range for i18next-parser. Vite warned about large chunks and future configuration loading. The 196 database tests and 172 Worker tests passed serially. The unconfigured preview passed at the default timeout in isolation (4.007 seconds) and in the full Worker run (4.161 seconds).

All 25 content observations agreed and all 388 migration checks passed. Independent inventory review verified seven ports on seven distinct pinned Portal paths. Removing this assignment restored the previous manifest with 1,858 operations. Regeneration was repeatable with 10,202 paths, 69 groups and six pending decisions. The audit retains 359 historical operations, 37 scenarios, 66 comparison files and 95 proposals. Remediation adds 1,506 operations and 144 files. This batch extends an existing comparison.

### Mobile expiry recovery

The packaged Ghost client repeated the [mobile timeout previously seen on the source build](G16a-single-consent.md#verification). In `expiry at 390` the recovery redirect check passed. After clicking Menu the [Account link](../../packages/parity/test/email-signout.test.ts#L346-L352) did not become visible in ten seconds. The visit stopped before the identity, profile and final request checks. The unchanged case passed on retry, then both widths passed immediate code entry and expiry recovery together. Repeat on packaged Ghost with the client overrides unset.

```sh
pnpm parity test/email-signout.test.ts -t 'expiry at 390' --reporter=verbose
pnpm parity test/email-signout.test.ts -t '(expiry|code) at' --reporter=verbose
```

Independent diagnosis identified missing evidence on that attempt. The comparison did not establish whether the menu expanded, whether the link existed in the DOM or whether the [welcome notice](G16a-code-expiry.md#visual-review) covered the header. Capture these states and the authenticated status on recurrence, preserving the first-click check. The cause remains open.

## Review and limits

**Focus after a click.** Independent code review found the first comparison accepted either the document body or the account heading. Both Ghost clients left focus on the body. Requiring the same target exposed six failures on the first Worker correction. The heading took focus after refusal and success at both widths and kept it through both automatic dismissals on mobile. Clicking Close on desktop had already moved focus off the heading.

The [button](../../apps/worker/src/members/account.tsx) now distinguishes pointer clicks from keyboard activation. On return from a click, the Worker leaves focus on the document. All four focus checks passed at each width. In the Worker reader-change test, pressing Enter kept the account heading as a focus target. A second reader with disabled delivery took over the session. A focus refresh cleared the first reader’s error and left both delivery flags set. Keyboard activation on Ghost, Space, spoken output and touch remain unverified here.

**Hover after refusal.** The visual reviewer found a gray Manage row in the Worker’s refusal and cleared views. Moving the pointer off and back onto Manage changed the background from transparent to `rgb(248, 248, 248)` on the first correction at both widths. Opacity stayed at 1. Both Ghost clients retained their resting colors. The [scoped rule](../../apps/worker/src/members/portal.css) now keeps the delivery warning row unshaded like the [pinned list](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/frame.styles.ts#L709-L739).

The reviewer compared 16 sets of three private captures and rechecked the 16 final Worker views. The two Ghost builds produced identical images. The final warning row stayed white, the two-line error wrapped at the same point, and the selected switch, help, dismissal, success and reopened states agreed. Keep the [earlier icon, spacing, button color and backdrop differences](G16a-single-restore.md#review-and-limits) and [animation and error triangle](G16a-single-retry.md#visual-review-and-limits) open.

The intercepted 500 tests browser recovery. Server rollback, concurrent requests, dismissal during a pending action, other edits, direct help, provider removal and actual delivery are outside this comparison. No exception was approved.

## Failed refresh after restoration

The next [G16a comparison](../audit/follow-ups.md#g16--account-and-subscription-screens) concerns a successful DELETE followed by a refused profile read. The pinned [session reader](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L334-L345) returns null for an HTTP error. The [refresh action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L924-L944) handles a null result differently from a thrown error. The visible result needs browser evidence.

After #10, #31, #34, #35, #208–212, #219, #221, #223 and #228–235, repeat this fixture on both Ghost clients first and then the Worker at both widths. Let the local DELETE complete. Intercept only the following member GET with a local 500. Compare the notice, destination, controls, focus and recovery by reopening without a second write. Verify the real saved delivery flag, subscription, comment preference, identities, independent owner and inboxes through both APIs. Keep rejected network requests, delays, overlapping actions, providers and actual delivery separate. Leave #45 open.

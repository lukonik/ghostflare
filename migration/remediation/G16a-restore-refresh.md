# A failed profile refresh after re-enabling emails

[Phase 8.5 · #236](https://github.com/lukonik/ghostflare/issues/236) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 23 · Requires #10, #31, #34, #35, #208–212, #219, #221, #223 and #228–235.

[Batch 190](https://github.com/lukonik/ghostflare/blob/08eb03f55ae7f55368499c8eb0ebec1140e45ee5/migration/sessions/phase-8.5.md#resume) assigned [a failed profile read after a successful restoration](G16a-restore-retry.md#failed-refresh-after-restoration). The publication has one newsletter, comments off, no configured provider and no provider suppression record. After the free reader signs up, the fixture sets only the local disabled flag. A separate browser context holds the owner session.

## What the confirmation means

**Delivery is enabled as soon as the server accepts Re-enable emails.** A failed profile read can leave **Emails disabled** on screen after the confirmation. Reload the account to see the saved result. No second submission is necessary.

| Step | Expected result at 1280 and 390 pixels |
| --- | --- |
| Open Emails → Manage | Account Home shows the selected newsletter, help and delivery warning. Manage opens the explanation with Back, Close popup and Re-enable emails. |
| Click Re-enable emails | One bodyless `DELETE /members/api/member/suppression/` reaches the publication and returns 204. **You have been successfully resubscribed** appears on the explanation before the profile read finishes. |
| Intercept the next `GET /members/api/member/` with a local 500 | The explanation stays open with the success notice, a disabled button and a spinner. Back and Close popup are enabled. On the phone the notice covers both buttons. The address still ends in `#/portal/account`. No refusal appears. |
| Click Close notification on desktop or wait for dismissal on mobile | The button again says **Re-enable emails** and is enabled. Focus stays on the document. The browser sends no further member request. |
| In a separate desktop visit, click Back before closing the confirmation | Account Home shows the confirmation and the earlier warning together. Dismissing the notice leaves the warning, Manage, selection and help intact. Neither click refreshes the account or moves focus to a control. |
| Open the same account in a fresh document | One profile read restores Account Home. The switch is on, **Subscribed** and **Not receiving emails?** are visible and the warning, Manage and confirmation are gone. There is no second write. |

Both after the failed refresh and after reopening, independent member and Admin reads must agree that suppression is false with null info. Both retain the original UUID, address, free status, sole active newsletter, enabled comment notifications and empty paid subscriptions. Admin retains the member ID and subscribed flag. The legacy member field stays false. The signed reader identity is unchanged. The reader receives 403 at the staff profile, the owner retains staff access with no member session and neither inbox gains a message.

## Reference behavior

The [member client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L334-L345) resolves a non-OK profile response to null. The [refresh action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L924-L945) returns null as well. The [action handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L1254-L1261) turns that into an empty update. The [dispatcher](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/app.jsx#L1151-L1179) has already cleared the previous timer and put the refresh in progress. It receives no new action to replace it.

Consequently the [disabled email screen](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/email-suppressed-page.tsx#L13-L45) stays open. The [action button](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/action-button.tsx#L146-L166) shows its spinner until [dismissing the notice](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/popup-notification.jsx#L80-L123) dispatches a different action. The pinned [component test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/unit/components/pages/email-suppressed-page.test.tsx#L15-L30) covers the initial submission. The [browser comparison](../../packages/parity/test/email-disabled.test.ts) follows the failed read and recovery.

Both Ghost 6.85.0 clients showed the same screens. The source-built Portal makes an additional `GET /members/api/member/metafields/custom/` after the profile read on reopening. Its [startup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/app.jsx#L421-L431) requests the [custom field directory](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/custom-fields.ts#L65-L89). The packaged Portal omits that request. An early test used an undefined error constant. After correction, the initial three-request expectation failed at both widths on the source build. The final comparison checks the exact sequence separately for that build. Custom field behavior remains open.

## Worker correction

On [08eb03f](https://github.com/lukonik/ghostflare/commit/08eb03f55ae7f55368499c8eb0ebec1140e45ee5), both Worker visits timed out waiting for **Emails disabled**. The [restoration handler](https://github.com/lukonik/ghostflare/blob/08eb03f55ae7f55368499c8eb0ebec1140e45ee5/apps/worker/src/members/portal.tsx#L465-L515) treated the failed profile read as a failed delivery change. It cleared the confirmation and returned to Account Home with an error.

The [corrected handler](../../apps/worker/src/members/portal.tsx) retains the confirmation on a server error during this read. The [button](../../apps/worker/src/members/account.tsx) shows a rotating ring until the notice clears. Only that action remains busy once the request ends. Back, Close and session refresh are available. The Worker still checks the reader before the write, reloads on a refused session or reader conflict and checks identity and address on a successful profile response. The separate preferences screen and [provider guard](../../apps/worker/src/members/preferences.ts) are unchanged.

### Back before dismissal

Independent review traced [Back](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L54-L68) to a page change that preserves the popup. A separate desktop visit reproduced the difference. The first Worker correction lost the confirmation and focused the heading. Both Ghost clients kept the confirmation, the previous warning and document focus. The corrected Worker reuses the pointer return behavior and preserves the notice and its timer. A fresh read clears the old warning.

At 390 pixels a direct attempt to click Back while the confirmation was visible timed out after 1.2 seconds on all three clients. The success notice intercepted the pointer. The mobile comparison waits for dismissal. It does not force a click through the notice.

## Reproduce

Run the [reference checks](../../docs/reference.md) and [workspace checks](../../docs/workspace.md). Use Ghost 6.85.0 with SQLite, Source 1.7.7 and the packaged and source-built Portal 2.72.0 clients in turn. Then use the Worker with local D1. Keep credentials, messages, links, codes, signed responses, logs and captures private.

Follow the [three-client comparison](../../packages/parity/README.md#reopen-after-a-failed-profile-refresh) in changed and restored modes. The site receives the real DELETE. The browser substitutes a local 500 only for the first following profile GET. Checks through the API clients bypass the browser interception. Run the full [delivery](../../packages/parity/README.md#compare-account-home-with-disabled-email) and [help](../../packages/parity/README.md#open-help-from-the-single-newsletter) files, the [adjacent comparisons](G16a-restore-retry.md#reproduce), [content and inventory checks](G16a-single-retry.md#reproduce) and [serial preview checks](G05f-read-more.md#worker-preview-startup).

To reproduce the original regression, export 08eb03f to a clean directory. Copy in only the updated [delivery comparison](../../packages/parity/test/email-disabled.test.ts), install with the frozen lockfile, build, set `PARITY_WORKER=1` and run the following command. Repeat on the corrected build.

```sh
pnpm parity test/email-disabled.test.ts -t 'single-refresh-' --reporter=verbose
```

## Verification

The changed runs alter results only in memory. Each standard visit caught 48 changes, including an incorrect delivery flag, a missing spinner, moved focus and a missing delivery write. The desktop Back visit caught 49, including a missing confirmation. Both Ghost clients detected 791 differences apiece across the delivery visits. The Worker detected 798 including the four changes of reader. The help comparison detected 124 changes per client.

| Client | Delivery visits passed | Help visits passed |
| --- | --- | --- |
| Packaged Portal | 22 | 4 |
| Source-built Portal | 22 | 4 |
| Worker | 26 | 4 |

The two Ghost clients ran separately when sharing ports. The earlier delivery cases, the two failed reads and the desktop Back case ran in separate groups. The Worker passed the full file on an isolated build installed offline with the same application and test files. The checkout build repeated all three new visits and both delivery notice and delivery error reader changes. The separate Content newsletter directory comparison passed on both sites.

Across attempts, 96 cases matched by file and name across 33 files on packaged Ghost and the Worker. Six additional Worker cases passed. The source-built Portal passed 30 corresponding cases across nine files. The [signup failure](G16a-single-restore.md#verification) and [unsuccessful confirmation](G16a-email-pending-signout.md#verification-and-limits) did not recur. Their causes and the [mailbox decoding observation](../../packages/parity/staff-mail.ts#L245-L255) stay open. The comparisons retain the distinct outcomes on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision).

The [Admin newsletter timing issue](G16a-newsletter-help.md#verification-and-review) recurred on the Worker. The local status API reported two completed recipients. After reloading the editor, the [comparison](../../packages/parity/test/newsletter-delivery.test.ts#L333-L357) saw “Email submitted” without “2 of 2 recipients processed.” The [label can come from the post](../../apps/worker/src/admin/editor/newsletter-delivery.tsx#L78-L83) while the count requires the status query. The unchanged delivery and preview comparisons passed on both the isolated build and the final checkout build. The timing of the failed read remains open.

The Ghost pin, startup, smoke check and shutdown passed. Frozen installs, builds, type checking, lint, formatting and all 25 content observations passed. The upstream installs warned about pnpm settings and the Node engine range for i18next-parser. Vite warned about large chunks and future configuration loading. The 196 database tests and 172 Worker tests passed serially. The unconfigured preview passed at the default timeout alone in 4.994 seconds and in the suite in 3.811 seconds.

Independent inventory review verified nine ports on eight distinct pinned Portal paths, including separate actions for refresh and Back. Removing only #236 restored the earlier manifest with 1,865 operations. Regeneration was repeatable. The manifest covers 10,202 paths in 69 groups, with six decisions pending. All 389 migration checks passed. The historical audit retains 359 operations, 37 scenarios, 66 comparison files and 95 proposals. Remediation adds 1,515 operations and 144 comparison files.

### Mobile expiry recovery

The [packaged Ghost timeout](G16a-restore-retry.md#mobile-expiry-recovery) recurred on the separate sign-in code expiry visit at 390 pixels. After the recovery redirect and one Menu click, Account did not become visible within ten seconds. The link existed in the navigation and the member profile returned 200. The notification frame was not the element under the menu center at timeout. The menu button had no `aria-expanded` attribute. The case stopped before its final signed identity, owner, inbox and request checks.

Independent diagnosis confirmed that Source 1.7.7 marks its open navigation with `.is-open`. The Worker uses `aria-expanded`. The [updated diagnostic](../../packages/parity/test/email-signout.test.ts) records the menu and link state before and after the original mobile click and on failure, without changing the assertion or retrying the click. The first failing run had only the timeout sample. It cannot establish whether the menu opened or the welcome notice covered Menu earlier. The [individual retry and four code and expiry visits](G16a-restore-retry.md#mobile-expiry-recovery) passed with the original timeout. The cause stays open.

## Review and limits

Independent code review identified the early loss of the confirmation on Back and a gap in the timeout diagnostic. The reviewer verified the corrections. Visual review compared 16 matched sets of three private captures. The spinner and notice, button after dismissal, old warning on Back and restored screen after reopening agreed. The phone overlay was visible on all three clients. We tested the blocked Back click and checked that Close popup was enabled. We did not click Close popup through the overlay.

Keep the [earlier differences in button color, icon, spacing and background](G16a-single-restore.md#review-and-limits) open. These visits used pointer activation. They do not establish keyboard focus appearance, spoken output, touch behavior or exact animation timing. The Worker labels the loading button “Re-enabling emails”. The server error branch covers 5xx responses on this screen. Only 500 was exercised. Other status codes, malformed data, requests that never resolve, other preferences, overlapping edits, provider suppression and actual delivery need separate checks. No exception was approved.

## Network failure after restoration

Compare the other branch of the [refresh action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L924-L945) under [G16a](../audit/follow-ups.md#g16--account-and-subscription-screens). A rejected request reaches the catch block. The [screen](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/email-suppressed-page.tsx#L13-L39) requests Back on this failure. The notice, focus and previous profile need browser verification.

After #10, #31, #34, #35, #208–212, #219, #221, #223 and #228–236, use this fixture at both widths on both Ghost clients first, then the Worker. Let the local DELETE return 204. Abort only the following profile GET in the browser before any HTTP response. Check requests, notice, controls, focus, dismissal and recovery on a fresh visit without a second write. Verify both APIs, signed reader, newsletter, comment preference, saved delivery status, independent owner and both inboxes. Keep slow responses, overlapping actions, malformed responses, providers and actual delivery separate. Leave #45 open.

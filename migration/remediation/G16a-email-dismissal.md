# Closing Portal after a refused sign-in code

[Phase 8.5 · #217](https://github.com/lukonik/ghostflare/issues/217) · 28 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 23 · Requires #10, #31 and #212–216.

**Close returns a guest to the publication.** After a mistyped code, the original Worker closed the dialog but left the guest on the separate Portal page. The reader could no longer see the publication or its navigation. The Worker now returns to Source. Reopening Account Home in the same tab presents a blank sign-in form.

[Batch 171](https://github.com/lukonik/ghostflare/blob/0e24c091da36aba3d6f0f1d8e263d62d4a915e98/migration/sessions/phase-8.5.md#resume) assigned [this comparison](G16a-email-correction.md#closing-the-code-form). The [browser visits](../../packages/parity/test/email-signout.test.ts) use disposable publications with an independent owner, a free subscriber and local inboxes. The baseline is Ghost 6.85.0 with SQLite, Source 1.7.7 and Portal 2.72.0. The Worker uses local D1.

## What the reader sees

| Step at 1280 × 800 and 390 × 844 | Ghost and corrected Worker |
| --- | --- |
| Confirm a new address and sign out | The original inbox receives the signup message. The new one receives the change link. The single-session DELETE returns 204. Source offers Sign in and Subscribe. |
| Open Account Home and request sign-in at the confirmed address | A single POST returns 201. Only the new inbox receives a sign-in email. |
| Enter one incorrect code | The verification POST returns 400 with `INVALID_OTC` and no redirect. The focused field retains the entry. “Failed to verify code, please try again” appears above Continue. |
| Choose **Close popup** | The control is 44px wide and at least 44px tall. The dialog disappears. The browser returns to the publication root with no query or fragment. The desktop header and the phone menu show Sign in and Subscribe. |
| Follow `#/portal/account` again | Sign in opens with an editable, empty email field. No previous address, code field, refusal, account details or sign-out action appears. Closing this form also returns to the homepage. |

The guest navigation has no Account link. The comparison changes the fragment on the open publication in the same tab. A forced reload here could conceal retained state. Across both closes there is no additional send, verification, session deletion or sign-in exchange. The [code helper](../../packages/parity/portal-code.ts) stops after dismissal. It checks the entry in memory and hides the digits in the refusal captures.

After the refusal, after closing, on reopening and after the second close, the reader's profile and session both return 204. The staff lookup returns 403 for the guest. The owner retains the same staff ID and has no reader session. Admin finds the same free subscriber by the confirmed address only, with the same UUID, Admin ID, empty name and sole subscription to Sunday digest. The optional newsletter has automatic enrolment off. No more mail arrives in either inbox.

## Why the Worker stayed on Portal

Ghost’s [code screen](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/magic-link-page.jsx#L389-L396) uses the shared [close button](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/close-button.tsx#L14-L36) and [frame styles](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/frame.styles.ts#L548-L580). Its [close action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L70-L94) removes the [Portal fragment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/helpers.js#L4-L19), clears the pending redirect and resets the magic link page. The [action tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/actions.test.ts#L8-L46) check that the redirect is discarded while other page data survives. The next [guest account visit](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/app.jsx#L961-L978) opens a [fresh email field](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/signin-page.jsx#L12-L21).

[Source on the Worker](../../apps/worker/src/source/source.js) opens a separate document. Previously [Portal](../../apps/worker/src/members/portal.tsx) used the saved return path only for signed-in members. At both widths the button was named Close, the homepage check failed and the browser could not find the desktop Sign in link or phone Menu. The guest account forms now use the same [validated local path](../../apps/worker/src/members/plans-source.ts) as the signed-in account. Without that path, Portal still closes in place. The sign-in destination supplied to the mail request never determines where Close goes.

## Reproduce

Run the [reference checks](../../docs/reference.md), [workspace build](../../docs/workspace.md) and [sign-out comparisons](../../packages/parity/README.md#sign-out-after-confirming-a-new-email). Filter with `-t dismissal` for the two new visits. To reproduce the original failure, run this comparison and helper against a disposable Worker built from [0e24c09](https://github.com/lukonik/ghostflare/commit/0e24c091da36aba3d6f0f1d8e263d62d4a915e98). The added height check can stop the original build before navigation. The first comparison checked the label and destination before the size check was added.

Run the [adjacent groups](G16a-email-signout.md#reproduce) with the pinned discussion client and explicit email filenames. Use the [database, content and audit commands](G15d-comment-sorting.md#reproduce) and [serial Worker checks](G05f-read-more.md#worker-preview-startup). Finish the build before comparing the Worker.

## Review and verification

Independent code review checked the validated return path, the separate owner, guest reads and account switching safeguards. Independent visual review found a smaller close icon in the first corrected Worker. The [guest account styles](../../apps/worker/src/members/portal.css) now center the mark in the larger target. The comparison checks the control size and label on the refused code and reopened email forms.

The visual reviewer compared all 14 pairs in `packages/parity/test-results/email-dismissal/` and rechecked them after the adjustment. The close marks match on the guest forms at both widths. The separate signed-in account still has a smaller close icon on the Worker. The email label and placeholder differ. The phone sign-in form sits higher and the menu contents sit lower on the Worker. The stronger focus outline on the invalid input and the standalone desktop backdrop remain visible. Full keyboard order, spoken output, browser history traversal, other browsers, expiry and request limits remain separate.

Ghost first detected 48 deliberate differences across the two dismissal visits. Both restored visits passed. After the visual review, adding the size check and closing the reopened email form brought that total to 58. Both restored visits passed again. The final full comparison on each target detected all 154 deliberate differences and passed all nine visits after restoration. This includes the original link and code returns, the correction and the direct return to Source.

Across 20 comparison files, 60 shared cases passed on each site and five additional cases passed on the Worker. These include #10, #31, #105, #108 and #208–216. The checks retain the different observations on #131, #155 and #169. The Worker’s stale account controls still cannot change or sign out the next reader.

A local PowerShell loop split a single filename into characters and started unrelated Ghost comparisons. We stopped that run, removed its disposable publication and mailbox and excluded its output. The two email groups ran with the explicit filenames in the reproduction instructions.

The pin, reference startup, smoke and shutdown, both frozen installs and builds, typecheck, lint and formatting passed. The build tools warned about chunk size and compatibility of the pinned client's configuration. All 195 database tests, 145 serial Worker tests, 25 content comparisons and 358 migration checks passed.

Independent inventory review verified seven operations on seven pinned Portal paths, five ports and two replacements. Removing the new entries reproduced the previous manifest exactly, retaining all 1,707 earlier operations. Repeated generation covered 10,202 paths in 69 groups with six decisions pending. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,355 operations and 134 comparison files.

## Confirmation after a name change

[Earlier review](G16a-email-change.md#visual-review-and-limits) found that the Worker rejects email confirmation after an intervening profile write. The [D1 update](../../packages/database/src/members.ts) compares the profile version captured at the request. Ghost’s [confirmation branch](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/members-api.js#L325-L334) updates the email by member ID. The outcome after a name edit needs a paired browser check.

Continue [G16a](../audit/follow-ups.md#g16--account-and-subscription-screens) after #10, #31 and #212–217. At both widths, have the free subscriber request a change to an unused address, save a name change in Account settings while verification is pending, then follow the original confirmation link. Compare with no intervening edit. Verify the visible result, active address, saved name, member and Admin identities, newsletter choices, independent owner and both local inboxes. Preserve account switching, address reassignment and access checks. Keep other intervening writes, simultaneous changes, expiry, other browsers, suppression and paid accounts separate. Leave [#45](../sessions/phase-9.md) open. No exception approved.

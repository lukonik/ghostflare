# Correcting a Portal sign-in code

[Phase 8.5 · #216](https://github.com/lukonik/ghostflare/issues/216) · 28 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 23 · Requires #10, #31 and #212–215.

**A subscriber can correct one mistyped code without requesting another email.** The Worker showed the same retry message as Ghost, but placed it below Continue. It now marks the invalid field and puts the message immediately below it.

[Batch 170](https://github.com/lukonik/ghostflare/blob/169df8c0d736b05e7d8ce063073921b919950619/migration/sessions/phase-8.5.md#resume) assigned [this comparison](G16a-email-code.md#correcting-a-code). The [browser visits](../../packages/parity/test/email-signout.test.ts) use Ghost 6.85.0 with SQLite, Source 1.7.7 and Portal 2.72.0 first, then the local Worker with D1. Each visit uses a fresh publication, a free subscriber, a separate owner and local mail capture.

## What happens after a mistake

| Step | Ghost and corrected Worker at 1280 × 800 and 390 × 844 |
| --- | --- |
| Change the subscriber’s address and sign out | The original inbox receives signup mail. The new inbox receives the confirmation link. After confirmation the single-session DELETE returns 204. Source shows Sign in and Subscribe. |
| Open Account Home as a guest and request sign-in at the new address | A 201 response supplies a reference. One message with the code and link goes to the new inbox. The original inbox gets no more mail. |
| Enter one incorrect six-digit code | One verification POST returns 400 and one `BadRequestError` with code `INVALID_OTC`, message “Invalid verification code.” and no redirect. The page stays in place. The focused field keeps the entry. Portal shows “Failed to verify code, please try again” above Continue. |
| Check the account before correction | Both reader identity and profile reads return 204. Account Home and Sign out stay hidden. The owner still sees the same free member at the confirmed address only. No new mail arrives. |
| Edit the entry | Tab reaches Continue. Shift+Tab returns to Code. Deleting the last digit leaves the notice visible without submitting. Replacing the entry with the delivered code submits once more against the original reference. |
| Return to Account Home | The verification POST returns 200 and the member endpoint redirects with 302. The confirmed address and welcome appear. The success parameters clear while the account fragment remains. Reopening Manage shows only Sunday digest selected. |

The optional digest has automatic enrolment off. Restoring the defaults would therefore fail the comparison. Before and after correction, Admin finds the same member UUID and Admin ID, no name change and no extra subscriber. The subscriber gets 403 for the staff self lookup. The owner keeps the original staff identity with no member session. The [code helper](../../packages/parity/portal-code.ts) compares submitted values in memory. Refusal screenshots hide the field text. No delivered code is captured.

## Why the messages differ

Ghost’s [controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/controllers/router-controller.js#L1024-L1038) returns the punctuated message. The [API client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L545-L571) reads that error. The [translation list](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/errors.ts#L143-L199) has the phrase without a period. The [verification action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L207-L228) therefore uses its generic fallback. A source review initially predicted the API wording. The running client resolved the question.

The [action state](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/app.jsx#L1150-L1179) and [form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/magic-link-page.jsx#L234-L315) let the reader edit and retry. The [upstream test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/unit/components/pages/magic-link-page.test.jsx#L478-L498) uses mock error text. The [token provider](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/single-use-token-provider.js#L183-L201) checks the entry without consuming the sign-in on refusal. The Worker’s [verification route](../../apps/worker/src/members/index.ts) and [D1 exchange](../../packages/database/src/members.ts) already supported this retry.

## Reproduce

Follow the [reference checks](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [sign-out comparison](../../packages/parity/README.md#sign-out-after-confirming-a-new-email). For the original placement failure, use this comparison and helper on a disposable build of [169df8c](https://github.com/lukonik/ghostflare/commit/169df8c0d736b05e7d8ce063073921b919950619). Filter the run with `-t correction`. The later Worker checks for the error association and keyboard outline also require the correction.

Repeat the [adjacent groups](G16a-email-signout.md#reproduce) with the pinned discussion client and explicit email filenames. Use the [database, content, inventory and audit checks](G15d-comment-sorting.md#reproduce) and [serial Worker checks](G05f-read-more.md#worker-preview-startup). Complete the build before running the comparisons.

## Review and verification

At both widths the original Worker failed the message placement check. [Portal](../../apps/worker/src/members/portal.tsx) now gives the form its own alert, links it to Code and avoids duplicating it in the dialog. Independent review flagged a lost focus indicator on the invalid input. The [styles](../../apps/worker/src/members/portal.css) now keep the accent outline outside the red border. The Worker checks require visible keyboard focus, an invalid state and a nonempty ID linking the field to the alert. Independent review found no permission, persistence or cache change.

Each target detected the same 96 deliberate differences and passed all seven restored visits. At each width the link visit caught ten changes, first-entry success caught fourteen and correction caught twenty-two. Direct Source sign-in caught four more. After adding the keyboard checks, Chrome highlighted the selected synthetic typo despite the text mask. We moved End before the capture to collapse the selection. Both targets again detected all 44 deliberate differences in the two correction visits and passed the restored cases.

Independent visual review compared all 16 pairs under `packages/parity/test-results/email-correction/`. At both widths the refusal fits between the field and Continue, with no digits visible. Both sites show the welcome, the confirmed account and the same choices. The Worker adds an accent outline around the invalid field. Ghost shows a pale red halo. The Worker’s separate document leaves a different desktop backdrop. The email label, focus styling, phone form position, row spacing and Comments shading still differ. Spoken output and complete keyboard order remain unchecked.

Across 20 files, 58 shared cases passed on each site and five additional cases passed on the Worker. These include #10, #31, #105, #108 and #208–215. The checks preserve the different results on #131, #155 and #169. The Worker timed out waiting for the empty plans heading during a rebuild. All 15 cases in the nine affected comparison files passed together after the build. The cause of the timeout is unconfirmed.

The pin, reference startup, smoke check and shutdown, both frozen installs and builds, typecheck, lint, formatting, 195 database tests and 25 content comparisons passed. The unconfigured preview passed alone but exceeded five seconds in the first full Worker run. The other 144 tests passed. All 145 passed in a second serial run with the same timeout and compile cache. Warnings concerned bundle size and compatibility of the pinned client’s build tools.

Independent inventory review verified seven operations on seven pinned paths. Six are ports and one is a replacement. All 1,700 previous operations were preserved. Repeated generation covered 10,202 paths in 69 groups with six decisions pending. All 358 migration checks passed. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,348 operations and 134 comparison files.

## Closing the code form

The [G16a proposal](../audit/follow-ups.md#g16--account-and-subscription-screens) also requires cancellation evidence. [Close popup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/close-button.tsx#L14-L31) calls [closePopup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L70-L94), which removes the Portal fragment and drops a pending redirect. The Worker uses a separate document. The correction visits stayed on the code form until sign-in.

After #10, #31 and #212–216, repeat the guest account visit at both widths. Close the form after one refused entry without completing sign-in. Compare the close control, destination, guest navigation, account state and inboxes. Reopen Account Home from the publication and check the form for stale errors or input. Verify the active address, identities, newsletters and independent owner. Keep expiry, request limits, delivery failures, concurrent changes, other browsers, other sessions and paid accounts separate. Leave [#45](../sessions/phase-9.md) open. No exception approved.

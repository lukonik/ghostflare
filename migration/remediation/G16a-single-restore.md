# Restoring delivery with one newsletter

[Phase 8.5 · #232](https://github.com/lukonik/ghostflare/issues/232) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 23 · Requires #10, #31, #34, #35, #208, #209, #210, #211, #212, #221, #223, #228, #229, #230 and #231.

[Batch 186](https://github.com/lukonik/ghostflare/blob/deae60cd2aee8611948f7fa110f30bbecf34432c/migration/sessions/phase-8.5.md#resume) assigned the [single-newsletter branch](G16a-newsletter-help.md#single-newsletter-restoration). Each visit started with a free subscriber to the sole newsletter, comments off, a separate owner and isolated mail. The fixture changed only the local disabled flag after signup. No mail provider or provider suppression record was present.

## What the subscriber sees

**Re-enable emails returns to Account Home with a confirmation.** The subscriber keeps the newsletter and the stored comment preference. Both Ghost 6.85.0 clients showed “You have been successfully resubscribed” on **Emails disabled** while the profile refreshed. The message stayed on Account Home. The [starting Worker](https://github.com/lukonik/ghostflare/commit/deae60cd2aee8611948f7fa110f30bbecf34432c) restored delivery but omitted the message at both widths.

| Step | Ghost and the corrected Worker at 1280 and 390 pixels |
| --- | --- |
| Open **Emails → Manage** | Account Home initially shows the warning, **Subscribed** and **Not receiving emails?**. Manage opens **Emails disabled** with an explanation and no preference switches. |
| Choose **Back** | No member write or profile refresh. Account Home still shows the warning and Manage. Reopening shows the same state without a confirmation. |
| Choose **Re-enable emails** on a separate publication | One bodyless `DELETE /members/api/member/suppression/` returns 204. The confirmation appears before the profile read completes. One `GET /members/api/member/` returns 200 with `suppressed: false` and `info: null`. |
| Return and reopen | Account Home keeps `#/portal/account`. The warning and Manage disappear. The switch remains selected and help is available. The notice fits on one line. It closes by button on desktop and automatically on the phone. It stays gone on reopening. |

The member profile and Admin listing kept the same UUID, active address, free status, empty subscriptions, newsletter ID and name, and enabled comment notifications. Admin retained the same member ID and reported `subscribed: true`. The legacy profile field stayed false. The signed identity still matched the subscriber. The reader received 403 for the staff profile. The owner retained staff access and had no member session. Neither inbox gained mail. The [comparison](../../packages/parity/test/email-disabled.test.ts) checks recipients and actions without saving message bodies in evidence.

## Why the message survives

The pinned [button test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/unit/components/pages/email-suppressed-page.test.tsx#L17-L29) verifies the dispatch. The [removal action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L815-L829) creates a popup on success. [EmailSuppressedPage](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/email-suppressed-page.tsx#L13-L35) refreshes the member and chooses a destination. With one newsletter and comments off, [Back](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L55-L68) preserves the popup. The [preferences path](G16a-email-restore.md) switches pages and creates a new notice.

The [Worker](../../apps/worker/src/members/portal.tsx) now shows the notice on 204 for the Account Home path. It clears the notice on a failed refresh or a change of reader. The [account controls](../../apps/worker/src/members/account.tsx) follow the refreshed state, as in [AccountActions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx#L23-L37). The [server and D1 guards](G16a-email-restore.md) are unchanged.

## Reproduce

Run the [reference checks](../../docs/reference.md) and [workspace checks](../../docs/workspace.md). Follow the [delivery comparison](../../packages/parity/README.md#restore-delivery-with-one-newsletter) against Ghost 6.85.0 with SQLite, Source 1.7.7 and the packaged and source-built Portal 2.72.0 clients, then the local Worker with D1. Keep credentials, messages, links, codes, signed responses, captures and logs private.

To reproduce the original failure, build `deae60c` in a disposable checkout with only this revision’s `packages/parity/test/email-disabled.test.ts`. Set `PARITY_WORKER=1` and run `pnpm parity test/email-disabled.test.ts -t 'single-(back|enable)-' --reporter=verbose`. Expect two Back passes and two failures at the notice checks. For the hover difference, add the updated `apps/worker/src/members/portal.tsx` alone and rebuild. Repeat with [the final styles](../../apps/worker/src/members/portal.css). Run the [shortcut checks](../../packages/parity/README.md#open-help-from-the-single-newsletter), [adjacent comparisons](G16a-email-restore.md#reproduce) and [serial preview](G05f-read-more.md#worker-preview-startup).

## Verification

Each Ghost client caught 24 deliberate changes per Back visit and 37 per restoration, then passed all four visits. Both Back visits passed on the starting Worker. The two restoration visits failed the notice check during refresh and timed out waiting for the message on Account Home. After the notice fix the only failures in the four visits were the two hover checks. The final Worker caught all 122 deliberate changes and passed all four visits.

| Client | Deliberate differences detected across the delivery file | Restored visits passed |
| --- | --- | --- |
| Ghost with packaged Portal | 252 | 11 |
| Ghost with source-built Portal | 252 | 11 |
| Local Worker including both focus checks | 255 | 13 |

The [four help visits](G16a-newsletter-help.md) passed on all three clients.

The [adjacent runs](G16a-email-restore.md#reproduce) matched 96 shared cases by file and name across 33 files, plus six Worker cases. The source-built Portal passed 30 corresponding cases. The Worker ran those comparisons on the notice fix before the hover correction. The corrected build passed both the full delivery file and all four help visits. The local newsletter audience checks passed on the first attempt. The [Admin progress timing](G16a-newsletter-help.md#verification-and-review) and the decisions on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision) remain open.

**One signup failed on Ghost.** In the packaged client’s `Portal after sign-out / code at 1280` case, [signup](../../packages/parity/portal-email.ts#L50) returned `success=false` at [followLink](../../packages/parity/member-helpers.ts#L72). This occurred before the address edit, sign-out or code entry. The same check failed in [#222](G16a-email-pending-signout.md#verification-and-limits) on an email change after sign-out. Here the packaged client passed all four #222 visits. The isolated retry `pnpm parity test/email-signout.test.ts -t '/ code at 1280' --reporter=verbose` passed unchanged. Neither failure establishes a cause. The separate [mailbox decoding observation](../../packages/parity/staff-mail.ts#L245-L255) remains open.

The reference pin, startup, smoke check and shutdown passed. Frozen installs, builds, type checking, lint, formatting, 196 database tests, 171 Worker tests and 25 content comparisons passed. The upstream client installs warned about the Node engine for i18next-parser. Vite reported large chunks and warned about future config loading in the upstream builds. With a warm compile cache the unconfigured preview passed at the default timeout alone and in the serial suite (2.778 seconds in the suite). The isolated Worker build and final checkout build both passed all 13 delivery and four help visits.

The independent inventory check matched six ports to six pinned Portal paths. Removing only #232 restores the previous [manifest](../manifest.json) with all 1,836 operations. The [audit](../audit/remediation.mjs) retains 359 historical operations, 37 scenarios, 66 files and 95 proposals. Remediation now covers 1,483 operations and 144 additional files. This batch extends the comparison introduced in #229. Repeated generation retained 10,202 paths in 69 groups and six pending decisions. All 384 migration checks passed.

## Review and limits

Independent code review narrowed the heading check to **Emails disabled** while the profile read is held. The test releases the real request after observing the notice or reaching its wait limit. It then checks the actual response and destination. The two Worker focus visits change the signed-in reader from another tab. The second reader inherits neither the first reader’s action nor their success notice. Only the reader who chose Re-enable has delivery restored.

Independent visual review compared 18 sets of three captures in `test-results/email-disabled/`. The Ghost clients agreed. In `success-single-enable-390` and `dismissed-single-enable-1280` the first Worker fix showed a paler switch and a shaded row. At both widths the controls were enabled. Hovering over the switch reduced its opacity from 1 to 0.8 and changed the parent background from transparent to `rgb(248, 248, 248)`. The [pinned row](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/frame.styles.ts#L709-L739) keeps its resting colors.

The [style correction](../../apps/worker/src/members/portal.css) excludes the single-newsletter row from hover shading and keeps the enabled switch at full opacity. The reviewer rechecked all 18 Worker views. The row stayed white and the switch kept its color on success, after dismissal and after reopening at both widths.

The Worker still differs in icon size, typography, row spacing, desktop backdrop and the shade of the Re-enable button. The phone newsletter row starts about eight to ten pixels lower. These checks do not establish spoken output, touch behavior, switch edge clicks, precise notification timing, dismissal or account changes during a pending request, or handling of a slow or failed profile refresh. Keep direct help, contact actions, provider removal, Admin changes and actual delivery separate. No exception has been approved.

## Changing the sole subscription

The subscriber remained selected in every restoration here. [EmailNewsletterAction](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/components/email-newsletter-action.tsx#L14-L58) also lets the reader turn off the only newsletter. [The upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/unit/components/pages/AccountHomePage/email-newsletter-action.test.tsx#L18-L65) check the pressed state and keyboard dispatch. The [preference action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L759-L799) submits the selection independently of delivery.

For [G16a](../audit/follow-ups.md#g16--account-and-subscription-screens), after #10, #31, #34, #35, #208–212, #221, #223 and #228–232, compare the same local disabled fixture after turning off the newsletter. On separate visits turn it back on while delivery is disabled or choose Re-enable emails while unsubscribed. Check the requests, warning, switch, notices, help shortcut, both APIs, identity, owner, inboxes and reopening. Compare both widths on both Ghost clients first, then the Worker. Keep ambiguous signup inputs, signed links, concurrent edits, providers and actual delivery separate. Leave #45 open.

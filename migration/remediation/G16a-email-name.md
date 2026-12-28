# Confirming a new address after a name change

[Phase 8.5 · #218](https://github.com/lukonik/ghostflare/issues/218) · 28 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 23 · Requires #10, #31 and #212–217.

**The first verification email still works after a name edit.** The original Worker rejected that link with HTTP 400. The subscriber can now save a name, confirm the address and keep the same account and newsletter selection. No second message is needed.

[Batch 172](https://github.com/lukonik/ghostflare/blob/88cbf85f3bab0fc1c1e67f8536cdf2e1f0a8eb94/migration/sessions/phase-8.5.md#resume) assigned [this comparison](G16a-email-dismissal.md#confirmation-after-a-name-change). The [browser visits](../../packages/parity/test/email-name.test.ts) use Ghost 6.85.0 with SQLite, Source 1.7.7 and Portal 2.72.0, then the local Worker with D1. The packaged Portal and a build from the pinned source differ on the [Account Home label](#account-home-label).

## What the subscriber sees

Each visit starts with a new publication, an independent owner and an unnamed free subscriber. [The subscriber](../../packages/parity/portal-email.ts) switches from the default newsletter to Sunday digest, which has automatic enrollment off. A reset to the signup defaults would lose that selection.

| At 1280 × 800 and 390 × 844 | Observed result |
| --- | --- |
| Open Account Home, choose Edit and save an unused address | The empty profile PUT and identity read return 200. The email request returns 201. “Check your inbox to verify email update” appears. Only the new inbox receives verification mail. The original address remains active. |
| Leave the profile alone on the control visit | The name stays empty. No further profile write or email request occurs. |
| On the other visit, choose Edit again and save a name | The email field contains the original address. A single PUT with just the name returns 200, the new name and first name, the original address and the same newsletter. “Account details updated successfully” appears on Account Home. The reader closes it on desktop and waits for it to disappear on the phone. |
| Follow the original verification link | A 302 returns the subscriber to the publication root with the successful email change action and no token. “Success! Your email is updated.” appears and disappears. |
| Reopen Account Home, Edit and Manage | The new address is active. Edit retains the saved name or the blank control. Sunday digest alone is selected. |

Before the request, while waiting, immediately before confirmation and after reopening, the signed identity and reader profile agree with Admin. The UUID and Admin ID stay fixed. Admin finds one free subscriber at the active address and none at the other. There are no paid subscriptions. The reader receives 403 on the staff lookup. The owner keeps the same staff identity with no reader session. Only the original signup and the single verification message reach the two local inboxes.

## Why the original link failed

The pinned [profile form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/account-profile-page.jsx#L47-L75) passes the current email and edited name to [separate actions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L880-L917). The [client PUT](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L375-L414) sends only the name. The [authenticated route](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/members/account/routes.ts#L41-L48) and [controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/members-account.ts#L53-L63) select the current member. The [account service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/account-service.ts#L129-L152) filters the fields and rereads the account. On [confirmation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/members-api.js#L321-L334) Ghost updates just the email by member ID. Its [name test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members/middleware.test.js#L258-L276) and [confirmation test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/services/members/members-api/members-api.test.js#L366-L387) cover the actions separately.

The [original Worker](https://github.com/lukonik/ghostflare/blob/88cbf85f3bab0fc1c1e67f8536cdf2e1f0a8eb94/packages/database/src/members.ts#L611-L641) captured the profile timestamp at the email request. Saving the name advanced that timestamp. Both controls passed. Both renamed visits failed to return from the link. The [focused Worker test](../../apps/worker/test/member-email.test.ts) reproduced the 400 in place of the redirect.

The [D1 batch](../../packages/database/src/members.ts) now advances the version on matching pending changes with a signed-in name-only save. Both statements check the same live session. The first matches the member UUID, old address and previous version before the profile update. The new version increases even when two writes share a millisecond. Expiry, use count and destination stay unchanged. [Confirmation](../../apps/worker/src/members/index.ts) still checks identity, old address, version, absence of grants and provider customers and availability of the destination. No schema change.

On both original Worker visits the name message also lacked a close button. The [Portal result](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L1089-L1117) uses a [dismissible popup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/popup-notification.jsx#L28-L41). The [Worker](../../apps/worker/src/members/portal.tsx) now uses the existing timed popup for that message.

## Account Home label

The [pinned account action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx#L75-L89) labels the row **Account** even when a name exists. The installed Portal 2.72.0 and [Worker](../../apps/worker/src/members/account.tsx) show the saved name above the active email. The clients agree on the actual name in Edit. The test checks the row separately from the profile, email, Admin and newsletter results. Keep the packaged behavior pending a maintainer decision on which label to follow under G16a. No exception approved.

## Reproduce

Run the [reference checks](../../docs/reference.md), [workspace build](../../docs/workspace.md) and [name comparison](../../packages/parity/README.md#confirm-an-email-change-after-editing-a-name). To reproduce the 400, use a disposable checkout at [88cbf85](https://github.com/lukonik/ghostflare/commit/88cbf85f3bab0fc1c1e67f8536cdf2e1f0a8eb94) with the updated Worker test. Run `pnpm --filter @ghostflare/worker exec vitest run test/member-email.test.ts -t "a name save keeps"`. The final browser check stops earlier on the old build at the missing close action or persistent name notice. The initial comparison recorded the missing control and continued to the link.

Run the [adjacent groups](G16a-email-signout.md#reproduce) and [sign-out visits](../../packages/parity/README.md#sign-out-after-confirming-a-new-email) with the pinned discussion client where indicated. Use the [serial Worker checks](G05f-read-more.md#worker-preview-startup) and [database, content and migration checks](G15d-comment-sorting.md#reproduce).

## Review and verification

Independent code review checked the two conditional writes, session guard and address binding. The [Worker tests](../../apps/worker/test/member-email.test.ts) exercised two successive name edits, a return to the original email followed by another rename, a combined name and preference change with a fixed clock, a mismatched account and an expired session. A valid name save kept the pending change. A rejected edit left both the name and the pending change alone. Neither a superseded link nor an earlier version invalidated by a combined edit became usable again. Existing reassignment, occupied destination and provider checks also passed.

The initial comparison detected 68 deliberate differences on each site. We then checked the Account Home label against both Ghost clients. The packaged Portal, source build and corrected Worker each detected the same 70 deliberate differences and passed all four restored visits. The two additional checks reverse whether the saved name appears on Account Home after confirmation, once per width.

The [capture sets](../../packages/parity/README.md#confirm-an-email-change-after-editing-a-name) cover 28 states per client. Independent visual review confirmed the notices, active email, saved and blank fields, the label difference and the selected digest. The phone notice overlaps the upper part of the account icon. On the Worker the typed name has a stronger pink outline, the avatar is smaller and the notification close glyph is darker. Row shading and spacing differ. In the source build the Comments switch sits lower in its row. The desktop Ghost panel can sit about 30 pixels farther left. The Worker uses a separate document, so the backgrounds differ. Full keyboard order, spoken output and exact animation timing remain unchecked.

Across 21 comparison files, 64 shared cases passed on Ghost and the Worker. Five more passed on the Worker. Coverage included #10, #31, #105, #108 and #208–217. The source-built Portal repeated the four name comparisons separately. The observations on #131, #155 and #169 remain open.

The reference pin, startup, smoke and shutdown passed. The workspace, discussion client and separate Portal build passed frozen installation and build. Vite reported chunk size and upstream configuration warnings. Typecheck, lint, formatting, 195 database tests, 148 serial Worker tests at the default timeout, 25 content comparisons and 358 migration checks passed.

Independent inventory review verified ten operations on nine paths in the [manifest](../manifest.json), seven ports and three replacements. Removing the additions in memory restored the previous manifest with all 1,714 prior operations. Repeat generation covered 10,202 paths in 69 groups with six pending decisions. The [audit](../audit/remediation.mjs) retains 37 historical scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,365 operations and 135 comparison files.

## Changing a newsletter selection

The [account service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/account-service.ts#L29-L38) accepts newsletter edits independently of the email change. On the Worker, changing the newsletter list advances the profile version. This batch kept that list fixed after requesting verification.

Continue [G16a](../audit/follow-ups.md#g16--account-and-subscription-screens) after #10, #31 and #212–218. At both widths request an unused address, then use **Emails → Manage** to add the default newsletter while keeping Sunday digest. Follow the original link and compare with no intervening edit. Check the visible result, signed identity, current address, Admin record, both inboxes, saved choices and independent owner. Keep simultaneous changes, expiry, other edits, suppression, provider-linked and paid accounts separate. Leave [#45](../sessions/phase-9.md) open.

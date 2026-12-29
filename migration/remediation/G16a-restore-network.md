# Losing the connection after re-enabling emails

[Phase 8.5 · #237](https://github.com/lukonik/ghostflare/issues/237) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 23 · Requires #10, #31, #34, #35, #208–212, #219, #221, #223 and #228–236.

**A subscriber can see a success notice and an old delivery warning together.** The publication has already enabled delivery. When the profile request loses its connection, Portal returns to Account Home using its last copy of the profile. Loading the account in a fresh document clears the warning without another submission. Closing and opening Portal on the same page may keep the previous profile.

[Batch 191](https://github.com/lukonik/ghostflare/blob/74a30cd04354a30c98539e51f01bdcc8e0bdc8d4/migration/sessions/phase-8.5.md#resume) assigned the [rejected request](G16a-restore-refresh.md#network-failure-after-restoration). Each visit used a separate local publication with one newsletter, comments off, no mail provider and no provider suppression record. The fixture set only the local disabled flag after free signup. An independent browser context held the owner session.

## What the reader sees

The packaged and source-built Ghost 6.85.0 clients and the corrected Worker agreed at 1280 and 390 pixels.

| Step | Expected and observed result |
| --- | --- |
| Open **Emails → Manage** | Account Home shows the selected newsletter, help and a delivery warning. Manage opens **Emails disabled** with Back and **Re-enable emails**. |
| Choose **Re-enable emails** | The local publication receives one bodyless `DELETE /members/api/member/suppression/` and returns 204. **You have been successfully resubscribed** appears on the explanation before the profile read finishes. |
| Reset the connection for the following `GET /members/api/member/` | The browser reports `net::ERR_CONNECTION_RESET` with no HTTP response. Portal automatically returns to Account Home at `#/portal/account`. The confirmation, previous warning, **Manage**, **Subscribed** and **Not receiving emails?** are visible. Back and Re-enable emails disappear. No refusal appears. Focus stays on the document. |
| Choose **Close notification** on desktop or wait on mobile | The confirmation disappears. The old warning, enabled Manage button, switch and help remain. No control takes focus and there is no automatic retry. |
| Load the account in a fresh document in the same session | One profile read clears the warning and Manage. The selection and help remain. Only the source-built client also requests the [custom field directory](G16a-restore-refresh.md#reference-behavior) at startup. There is no second write. |

After the reset and again after the fresh page load, independent requests outside the browser interception confirmed `email_suppression` with `suppressed: false` and `info: null` on both the member and Admin APIs. Both kept the original UUID, address, free status, sole newsletter, enabled comment preference and empty paid subscriptions. The Admin member ID and subscribed flag stayed fixed. The legacy member field stayed false. The signed reader retained the same identity and received 403 for the staff profile. The owner retained staff access without a member session. Neither inbox gained mail.

## Why the destination differs

The [Ghost client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L334-L345) returns null for a [500 response](G16a-restore-refresh.md). A network rejection instead reaches the catch branch of [refreshMemberData](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L924-L945). The [explanation screen](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/email-suppressed-page.tsx#L13-L38) requests [Back](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L55-L68). This keeps the [successful removal notice](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L815-L841) and the earlier profile. [Account Home](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx#L23-L37) uses that profile to decide whether to show Manage.

The [upstream test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/unit/components/pages/email-suppressed-page.test.tsx#L15-L30) checks the initial submission. The [shared browser comparison](../../packages/parity/test/email-disabled.test.ts) checks the response, rejected read, automatic return and fresh visit.

Both visits on [74a30cd](https://github.com/lukonik/ghostflare/blob/74a30cd04354a30c98539e51f01bdcc8e0bdc8d4/apps/worker/src/members/portal.tsx#L469-L518) lost the confirmation and focused the heading. The old handler treated the read failure as a refused change. The [updated Worker](../../apps/worker/src/members/portal.tsx) catches the fetch rejection separately, preserves the original timer and uses the existing pointer return path if the reader is still on the same page. The separate preferences path, response parsing, session reloads and UUID and address checks are unchanged.

## Reproduce

Run the [reference checks](../../docs/reference.md) and [workspace checks](../../docs/workspace.md). Use Ghost 6.85.0 with SQLite, Source 1.7.7 and the two Portal 2.72.0 clients in turn, then the Worker with local D1. Keep messages, credentials, links, codes, signed responses, logs and screenshots private.

Follow the [three-client comparison](../../packages/parity/README.md#lose-the-connection-after-restoring-delivery) in changed and restored modes. The browser aborts only the first profile GET after the real DELETE. For the original regression, export 74a30cd, copy in only the new delivery comparison, install with the frozen lockfile and build. Set `PARITY_WORKER=1`, run the following command and repeat on the corrected build.

```sh
pnpm parity test/email-disabled.test.ts -t 'single-network-' --reporter=verbose
```

The first run recorded the lost confirmation and heading focus before the comparison checked the Account Home close label. On the original build the expanded test can stop earlier at the missing notice or **Close popup**.

Repeat the full [delivery](../../packages/parity/README.md#compare-account-home-with-disabled-email) and [help](../../packages/parity/README.md#open-help-from-the-single-newsletter) visits, [adjacent comparisons](G16a-restore-refresh.md#reproduce), [content and inventory checks](G16a-single-retry.md#reproduce) and [serial Worker checks](G05f-read-more.md#worker-preview-startup).

## Verification

The [delivery comparison](../../packages/parity/test/email-disabled.test.ts) changes observations only in memory. Each connection reset visit detected 51 alterations, including an HTTP response in place of the rejected read, a missing confirmation, moved focus, an absent warning, a wrong saved flag and a missing delivery write. The two Ghost clients each detected 893 altered observations across the file. The Worker detected the same alterations plus seven in its four changes of reader. The [help shortcut](../../packages/parity/test/newsletter-help.test.ts) detected 124 changes per client.

Each Ghost client passed 24 restored delivery visits. The local Worker passed all 28, including all four reader changes. All three clients passed the four help visits. The Ghost clients ran separately on shared ports. The Worker used a clean export installed offline with the same application and comparison files. The final checkout build repeated the two connection resets, three HTTP 500 visits and four reader changes. All nine passed.

The reference pin, startup, smoke check and shutdown passed. Frozen installs, builds, type checking, lint, formatting, 25 content observations, 196 serial database tests and 172 serial Worker tests passed. The unconfigured preview passed at the default timeout alone in 3.685 seconds and in the suite in 3.614 seconds. The upstream installs warned about pnpm settings and the Node engine range for i18next-parser. Vite warned about large chunks.

The packaged Ghost and Worker runs matched 96 adjacent cases by file and name across 33 files. Six additional Worker cases passed. The source-built client passed 30 corresponding cases across nine files. The separate Content newsletter directory comparison passed on both sites. The discussion comparisons retained the differences on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision).

The [mobile expiry timeout](G16a-restore-refresh.md#mobile-expiry-recovery), [newsletter progress timing](G16a-restore-refresh.md#verification), [signup failure](G16a-single-restore.md#verification) and [unsuccessful confirmation](G16a-email-pending-signout.md#verification-and-limits) did not recur. Their causes and the [mailbox decoding observation](../../packages/parity/staff-mail.ts#L245-L255) remain open.

Independent inventory review verified eight ports on seven pinned Portal paths. The two actions on the same path cover the failed refresh and the automatic return. Removing only #237 reproduced the previous manifest with 1,874 operations. Repeated generation retained the same 10,202 paths, 69 groups and six pending decisions. All 390 migration checks passed. The historical audit still covers 359 operations, 37 scenarios, 66 comparison files and 95 proposals. Remediation now accounts for 1,523 additional operations and 144 comparison files.

## Review and limits

The expanded control comparison and independent code review identified a second mismatch. On Account Home the Worker labeled the button **Close**. Ghost renders the [account close button](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/components/account-main.tsx#L9-L15) with the accessible name [Close popup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/close-button.tsx#L19-L29). The first correction timed out on that exact name at both widths. Signed-in Account Home now uses **Close popup**. Review also found that waiting five seconds after a desktop click could allow [automatic dismissal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/popup-notification.jsx#L80-L123) to mask a broken click. The desktop check now requires dismissal within one second. The reviewer verified both changes.

Independent visual review covered ten matched sets of three captures. On all three clients the phone notice overlaps the account icon and covers **Close popup**. The notice's own close control remains visible. The comparison checks the enabled state of Close popup without attempting to click through the notice. The Worker has a smaller avatar, extra vertical spacing, a lighter Re-enable button and differences in typography and icons. The desktop page backgrounds differ. Keep these differences open.

These visits used a pointer and a browser connection reset. Keyboard activation, spoken output, touch, precise timing, malformed data, slow or overlapping requests, other preferences, provider suppression and actual delivery remain separate. No exception was approved.

## Direct newsletter help

[G16a](../audit/follow-ups.md#g16--account-and-subscription-screens) still needs the direct help comparison recorded under [G16](../gaps.md#g16). The [pinned route](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/app.jsx#L1447-L1453) marks help opened by URL as direct. The [help screen](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/email-receiving-faq.tsx#L16-L39) uses that flag to decide whether to show Back. The [link test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/portal-links.test.jsx#L402-L418) checks the title. The [Account Home shortcut](G16a-newsletter-help.md) visits enter from inside Portal.

After #10, #19, #31, #34, #35, #108, #208–212, #219, #221, #223 and #228–237, open `#/portal/account/newsletters/help` directly as a free subscriber with one newsletter and comments off. Use separate ordinary and locally disabled fixtures. Compare with the Account Home shortcut at both widths on both Ghost clients first, then the Worker. Check the address, sender and support text, link destination without launching mail, controls, focus, closing and fresh Account Home. Verify no writes or new messages, both APIs, identity, independent owner, delivery status and saved preferences. Keep contact actions, profile edits, guest access, the separate disabled-email link, providers and actual delivery out of this comparison. Leave #45 open.

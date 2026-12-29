# Changing the sole newsletter subscription

[Phase 8.5 · #233](https://github.com/lukonik/ghostflare/issues/233) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 23 · Requires #10, #31, #34, #35, #208–212, #221, #223 and #228–232.

[Batch 187](https://github.com/lukonik/ghostflare/blob/16784a2a84baf86100eae7f227c1ae5677dc6151/migration/sessions/phase-8.5.md#resume) assigned [changing the sole subscription](G16a-single-restore.md#changing-the-sole-subscription). Each disposable publication had one newsletter, comments off, a free subscriber, a separate owner and isolated mail. After signup the fixture set only the subscriber’s local disabled flag. There was no configured provider or provider suppression record.

## What the subscriber sees

**Re-enable emails leaves an unsubscribed reader unsubscribed.** Ghost says “You have been successfully resubscribed” even when the active newsletter list stays empty. The Worker shows the same notice. The switch and both APIs show the saved choice.

| Action on Account Home | Both Ghost 6.85.0 clients and the corrected Worker at 1280 and 390 pixels |
| --- | --- |
| Click **Email newsletter** | One `PUT /members/api/member/` with `{"newsletters":[]}` returns 200. The switch turns off, the label changes to **Unsubscribed** and **Not receiving emails?** disappears. The warning and **Manage** remain. No save notice or profile refresh. Reopening keeps this state. |
| Opt back in with Enter on desktop or Space on the phone | One further PUT sends the public directory record for that publication. The response is 200. The focused row shows **Subscribed** and offers help again. Delivery remains disabled. No save notice or profile refresh. Reopening keeps the new choice. |
| On a separate visit, choose **Manage → Re-enable emails** after opting out | One bodyless `DELETE /members/api/member/suppression/` returns 204. The notice appears on **Emails disabled** before the profile read finishes. The GET returns 200. Account Home keeps the notice and removes the warning and **Manage**. The switch stays off and help stays hidden. |
| Dismiss the notice on desktop or let it disappear on the phone | Reopening retains ordinary delivery and no newsletter. No notice returns. |

The member and Admin reads agreed on the free reader’s UUID, active address, empty paid subscriptions, enabled comment notifications, newsletter list and suppression state. The Admin ID stayed fixed and Admin’s `subscribed` followed the active list. The legacy member field remained false throughout. Signed identity still matched the reader. The reader received 403 for the staff profile. The owner kept staff access without a member session. Neither inbox gained a message.

## Why the requests differ

The pinned [single switch](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/components/email-newsletter-action.tsx#L14-L59) uses the [site directory](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/helpers.js#L544-L551). Its [tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/unit/components/pages/AccountHomePage/email-newsletter-action.test.tsx#L18-L81) cover the pressed state and keyboard activation. The [action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L759-L799) only asks for a success popup when the caller supplies a message. The single switch omits it. [Manage](G16a-email-newsletter.md) still sends IDs and asks for a notice.

The [starting Worker](https://github.com/lukonik/ghostflare/commit/16784a2a84baf86100eae7f227c1ae5677dc6151) used the Manage behavior on the single switch. All four visits failed. Each of six changes produced an extra notice, and both opt-ins sent only an ID. The [corrected switch](../../apps/worker/src/members/account.tsx) submits the selection without success text. The [directory](../../packages/database/src/newsletter-directory.ts) reuses the [eleven public fields](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/newsletters.js#L7-L23). The comparison checks the complete payload against the same publication’s keyed Content API, so IDs and timestamps need no substitution.

The [Worker handler](../../apps/worker/src/members/preferences.ts) provides the full row only for a signed-in member with one newsletter and comments off. Guest and preference responses keep their compact shape. The directory remains private and uncached. The server still checks the active session and reader precondition, validates IDs and ignores other newsletter fields on writes. Ghost [reads back the saved account](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/account-service.ts#L141-L153) after the [selection by ID](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/repositories/member-repository.js#L1018-L1047). The Worker retains its [guarded D1 write](../../packages/database/src/members.ts). [Removing the delivery flag](G16a-email-restore.md) still makes no selection.

## Reproduce

Run the [reference checks](../../docs/reference.md), [workspace checks](../../docs/workspace.md), [shared comparison](../../packages/parity/README.md#change-the-sole-subscription-while-delivery-is-disabled) and [help visits](../../packages/parity/README.md#open-help-from-the-single-newsletter). Use SQLite with Ghost 6.85.0, Source 1.7.7 and the packaged and source-built Portal 2.72.0 clients separately, then local D1. Keep credentials, links, codes, signed responses, messages, logs and captures private.

In a disposable checkout of `16784a2`, add only this revision’s [delivery comparison](../../packages/parity/test/email-disabled.test.ts), build and run `pnpm parity test/email-disabled.test.ts -t 'single-(rejoin|unselected)-' --reporter=verbose` with `PARITY_WORKER=1`. To isolate the keyboard difference after correcting the notice and selection, use this revision with native `disabled={busy}` on the single switch in place of `aria-disabled={busy}`. Rebuild and rerun with `-t 'single-rejoin-'`. Repeat on the final build.

Run the [adjacent account checks](G16a-email-restore.md#reproduce) and `pnpm parity test/content-newsletters.test.ts --reporter=verbose` on both sites. Use the [serial preview check](G05f-read-more.md#worker-preview-startup). For the fixture isolation check, run `pnpm --filter @ghostflare/worker exec vitest run test/member-email.test.ts --maxWorkers=1 -t 'only the signed-in single switch|adding a newsletter keeps'`.

## Verification

Each client detected 41 altered results per keyboard visit and 56 per restoration, or 194 across four visits. The [earlier checks](G16a-single-restore.md#verification) remain in the same file. Changed mode alters individual observations in memory. The original packaged-client probe timed out looking for **Subscribed** alone at both widths. Help shares the paragraph. The comparison now waits for the pressed state and checks the label and help separately. Both widths passed.

| Client | Changes detected in the delivery file | Restored delivery visits | Help visits |
| --- | --- | --- | --- |
| Packaged Portal | 446 | 15 | 4 |
| Source-built Portal | 446 | 15 | 4 |
| Local Worker with both reader-switch checks | 449 | 17 | 4 |

The [earlier visits](G16a-single-restore.md#verification) ran in separate groups by port. After visual review we repeated the keyboard visits with the focus assertion on both Ghost clients. The final isolated Worker build passed all 21 delivery and help visits together. The earlier Worker build ran the adjacent account comparisons before the focus change.

The [adjacent runs](G16a-email-restore.md#reproduce) matched all 96 shared cases by file and test name across 33 files. The Worker passed six additional cases. Source-built Portal matched 30 corresponding cases across nine files. Both audience visits passed on each site with a loopback receiver. The checks retain separate observations for [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision). All three decisions remain open.

**One mobile recovery timed out.** In the source-built Portal’s `expiry at 390` visit the redirect check succeeded. After opening the mobile menu, the [Account link](../../packages/parity/test/email-signout.test.ts#L346-L350) did not become visible in ten seconds. The direct retry with `-t 'expiry at 390'` passed unchanged. All four source-built visits passed on a repeat with `-t '(expiry|code) at'`. The cause remains open. Neither the [earlier signup failure](G16a-single-restore.md#verification) nor the [unsuccessful confirmation](G16a-email-pending-signout.md#verification-and-limits) recurred. Keep the separate [mailbox decoding observation](../../packages/parity/staff-mail.ts#L245-L255) open.

Independent code review found that the optional digest from another test could turn the single-switch fixture into a two-newsletter publication. Running the digest test first reproduced the extra row. The [fixture](../../apps/worker/test/member-email.test.ts) now clears that digest after clearing users. Both tests passed in that order, as did all 38 member email tests. Guest reads before and after an authenticated read retained the compact response. The broader Content directory comparison also passed on both sites.

The reference pin, startup, smoke check and shutdown passed. Frozen installs, builds, type checking, lint, formatting, all 196 database tests, 172 Worker tests and 25 content observations passed. The serial Worker suite ran on a clean export with the changed source and tests verified against the checkout. The unconfigured preview passed at the default timeout in isolation and in the suite (4.065 and 4.651 seconds). Upstream installs warned about the i18next-parser engine. Vite warned about large chunks and future config loading.

Independent inventory review verified nine ports and one replacement against ten pinned files. Removing #233 reproduced the prior manifest with all 1,842 operations. Repeated generation retained 10,202 paths, 69 groups and six pending decisions. All 386 migration checks passed. The audit retains 359 historical operations, 37 scenarios, 66 files and 95 proposals. Remediation adds 1,493 operations and 144 comparison files.

## Visual review and limits

Independent review paired 24 sets of three captures in `test-results/email-disabled/`. In both `rejoined-single-rejoin-1280` and `rejoined-single-rejoin-390`, the two Ghost clients showed a pink outline around the full row. The first Worker correction removed the extra notice but lost the ring. The new check showed the button lost both focus and `:focus-visible` during a save. Both Ghost clients retained them.

The switch now reports its busy state through `aria-disabled` and ignores activation while busy. The synchronous pending guard remains in place. The [focus style](../../apps/worker/src/members/portal.css) covers the row and leaves the help button separate, following the [pinned inset ring](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/frame.styles.ts#L727-L734). The isolated build passed both focus checks. The reviewer rechecked all 24 views and confirmed the ring at both widths.

The [existing visual differences](G16a-single-restore.md#review-and-limits) in icons, typography, spacing, backdrop and button shade remain. These visits do not establish touch behavior, complete keyboard traversal, rapid repeated activation, concurrent writes, notification timing, archive history, automations, provider suppression removal or actual delivery. No exception was approved.

## Recovery after a refused change

The [preference action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L800-L813) also handles a rejected save. The [upstream failure test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/email-subscriptions-flow.test.jsx#L219-L249) exercises the separate preferences screen. The single switch while delivery is disabled still needs a browser comparison of refusal and retry.

For [G16a](../audit/follow-ups.md#g16--account-and-subscription-screens), after #10, #31, #34, #35, #208–212, #219, #221, #223 and #228–233, use the same disposable subscriber and disabled delivery setup. Refuse the first opt-out PUT locally before it reaches the server. Compare the visible error, dismissal, switch, help, warning and focus. Retry once against the real local endpoint. Verify writes, both APIs, identities, inboxes and reopening. Check both Ghost clients at both widths first, then the Worker. Keep delayed and overlapping requests, other edits, providers, actual delivery and #45 separate.

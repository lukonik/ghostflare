# Checking the account address from newsletter help

[Phase 8.5 · #211](https://github.com/lukonik/ghostflare/issues/211) · 28 December 2026 · [G15d](../gaps.md#g15) and [G16](../gaps.md#g16) · Stories 15, 17, 20 and 23 · Requires #19, #31, #36, #108, #208, #209 and #210.

**Back from Account settings now returns the subscriber to the page that opened it.** The shortcut in newsletter help leads back to help. **Edit** on Account Home leads back to Home. The reader can close help and return to the homepage or article.

## What we compared

[Batch 165](https://github.com/lukonik/ghostflare/blob/09f06206040b88bd7f2758d8268c4f1864b48bee/migration/sessions/phase-8.5.md#resume) assigned [the shortcut missing in #209](G15d-empty-plans.md#account-settings-from-newsletter-help). We ran [the same browser comparison](../../packages/parity/test/portal-help.test.ts) on local Ghost 6.85.0 with SQLite and Portal 2.72.0 first, then on the Worker with local D1.

The [shared fixture](../../packages/parity/portal-support.ts) creates a Sunday digest with automatic enrollment off. A free reader signs up for the default newsletter through a local mailbox. A separate owner publishes **Harbor notes** and changes the support setting between visits. At 1280 × 800 and 390 × 844 the reader starts in a new document with the default address, then repeats with the saved custom address. Admin reads confirm both settings.

| Reader action | Ghost and corrected Worker |
| --- | --- |
| Choose **Manage → Get help** | Only the publication newsletter is selected. Tab reaches Back, Close popup, the **account settings area** button and then the mail link. Shift+Tab visibly focuses the shortcut again. |
| Press Enter on desktop or Space on the phone | Account settings shows blank Name with the Jamie Larson placeholder, the subscriber’s own email and an enabled Save button. The first two Tabs reach Back and Close popup. |
| Return with Shift+Tab and Enter | Help shows the same member address and shortcut. Both sender instructions still use `test@example.com`. The displayed support address and mail link use `noreply@127.0.0.1` or `harbor+help@example.test`. Neither link was activated. |
| Press Back again, then use **Edit** by keyboard | The second Back reaches Account Home. Edit opens the same fields. Back from this visit returns to Home with its correct support destination. |
| Choose **Manage → Get help** again, then Back | This time Back returns to Email preferences. Reopening and closing help returns to the homepage. |
| Choose **Account** on the published article, opening the menu on the phone | Clicking the shortcut and then Back restores the same help instructions. Close restores the article permalink without a fragment and the original body text. |

The member and Admin APIs retained the same UUID, name, email, free status and sole selected newsletter. The member API still showed no paid subscription. Local mail contained one message to the reader and none to the custom recipient. No profile change or email verification was submitted.

## Source and corrections

The [original Worker](https://github.com/lukonik/ghostflare/tree/09f06206040b88bd7f2758d8268c4f1864b48bee/apps/worker/src/members) suggested contacting support. The comparison timed out waiting for the button in the first instruction. A browser probe also found that the first Tab after Edit went to Name and that Close left the reader at `/members/portal/`.

- [Get help](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/newsletter-management.jsx#L232-L249) opens help without a previous page. The [first instruction](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/email-receiving-faq.tsx#L48-L71) records help as the previous page when opening the profile. [Edit](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx#L43-L89) records Account Home. Both paths now open the existing [member profile](../../apps/worker/src/members/account.tsx).
- [Profile Back](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/account-profile-page.jsx#L43-L45) restores the [previous page](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L55-L68) without clearing it. That explains the two destinations of [Back in help](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/email-receiving-faq.tsx#L24-L36). [MemberPortal](../../apps/worker/src/members/portal.tsx) remembers the shortcut visit through the first Back. Leaving help for Home, entering through Edit or following a new fragment clears that context.
- The [upstream profile test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/unit/components/pages/account-profile-page.test.jsx#L42-L52) checks Back before [Close popup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/close-button.tsx#L16-L36). The native dialog now takes focus before the actions on both help and profile. The [inline button](../../apps/worker/src/members/portal.css) uses the publication accent and visible keyboard focus.

### Independent review

The first correction passed the homepage journey. Review found that the test could tab past a skipped control and that [Account on an article](../../apps/worker/src/source/default.liquid) still left the reader in Portal. The extended test verifies the first three Tabs in help individually. It also [waits for Ghost Portal initialization](../../packages/parity/portal-fixture.ts) using the same check as [#108](../../packages/parity/test/subscription-readers.test.ts).

Ghost returned to **Harbor notes**. The Worker timed out waiting for the article after Close. Ghost [dismisses over the existing page](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L70-L94). The Worker opens a separate document. Account now uses the [same local path check as plans](../../apps/worker/src/members/plans-source.ts) on initial entry. With no eligible referrer it still closes locally. It does not replay a query or fragment. Both sites passed the extended comparison. Re-review confirmed both fixes and the unchanged #108 and #209 checks.

### Visual review and limits

Independent review compared 16 pairs in `packages/parity/test-results/portal-help/`. Both sites show a pink focus outline on the shortcut and on profile Back. The two profile entry paths show the same fields. The returned views show help again.

- In `shortcut-custom-390` Ghost has scrolled past the heading and top controls. The shortcut, member, sender and recipient remain visible. The shorter Worker instructions fit on the screen.
- In the returned views the custom recipient falls below Ghost’s captured area at both widths. The default also falls below it on the phone. The comparison reads the text and destination directly. [#209](G15d-portal-support.md) also checks the focused link in the viewport.
- The desktop help panel is about 600 pixels wide on Ghost and 480 on the Worker. The Worker shows a dialog outline on return, squarer Back focus and a different backdrop. Wider layout, browser history, fragments, direct help links, initial phone focus and spoken output remain separate. No exception was approved.

## Reproduce

Use the [reference](../../docs/reference.md), [workspace](../../docs/workspace.md) and [shortcut commands](../../packages/parity/README.md#open-account-settings-from-newsletter-help). For the original failure, run the new parity files in a disposable copy with the Worker at [09f0620](https://github.com/lukonik/ghostflare/commit/09f06206040b88bd7f2758d8268c4f1864b48bee). Rebuild before comparing.

Repeat the [first five groups](G15d-view-on-post.md#reproduce), [next two](G15d-return-last-reply.md#reproduce) and [last three](G15d-portal-support.md#reproduce). Add `test/portal-support.test.ts test/empty-plans.test.ts test/tier-access.test.ts test/preview-readers.test.ts` to the last command. Use [the database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [offline preview and serial Worker checks](G05f-read-more.md#worker-preview-startup).

## Verification

Both sites detected 24 deliberate changes to copies of the shortcut focus, profile addresses, Back destinations and returned article text. Both detected all 28 changes to the separate support comparison. The five restored cases for #108, #209, #210 and #211 passed on each site.

Across 56 files, all 129 shared cases passed on each publication. The Worker passed eight more cases skipped on Ghost. We matched test names and counted each passing case once, excluding changed runs. The comparison files include #31, #108 and every assignment from #131 through #211. The observations on #131, #155 and #169 still need maintainer decisions.

The reference pin, startup, smoke and shutdown passed. The workspace and isolated Comments UI export passed frozen installs and builds. The builds retained warnings about chunk sizes and upstream tool configuration. Typecheck, lint, formatting, all 195 database tests, 134 Worker tests and 25 content comparisons passed. The unconfigured preview passed separately and within the serial Worker suite at the default timeout.

All 356 migration checks passed. Independent inventory review matched ten operations on seven pinned Portal paths. Eight port the behavior directly. Two replace Ghost’s overlay focus and dismissal with native dialog focus and a return to Source. Removing the #211 entries in memory reproduced the prior manifest exactly. Repeated generation preserved the new manifest across 10,202 paths and 69 groups, with six classification decisions pending. The historical audit retains 37 scenarios, 359 operations, 66 test files and 95 proposals. Remediation adds 1,292 operations and 131 comparison files.

## Changing the email address

The profile checks confirmed the [known G16 difference](../gaps.md#g16). Ghost’s Email field is editable. The Worker shows it read-only. The Worker shortcut therefore describes checking the address. Ghost also offers to update it. [The pinned form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/account-profile-page.jsx#L157-L188) passes a changed address to [updateMemberEmail](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L880-L897). The [client request](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L646-L671) and [inbox notice](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L1116-L1140) need a separate running comparison.

Under [G16a](../audit/follow-ups.md#g16--account-and-subscription-screens), after #10, #31 and #211, compare a free subscriber changing only their email through Account settings with a separate owner and isolated mailbox. Cover leaving without saving, requesting verification, the active address while pending and completing the ordinary verification delivered locally. Check the member and Admin views, newsletter choices, visible notices, old and new mailbox effects and independent staff session. Keep expiry, invalid codes, competing edits, suppression, custom fields and paid accounts separate. Leave [#45](../sessions/phase-9.md) open.

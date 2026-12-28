# Contact support from a free subscriber’s account

[Phase 8.5 · #209](https://github.com/lukonik/ghostflare/issues/209) · 28 December 2026 · [G15d](../gaps.md#g15) and [member preferences](../gaps.md#g16) · Stories 15, 17, 20 and 23 · Requires #19, #31, #36, #108 and #208.

**Both Portal links now reach the address the owner saved.** The address shown in newsletter help changes with them. The two instructions about receiving newsletters still identify the sender.

## What changed

[Batch 163](https://github.com/lukonik/ghostflare/blob/65d10f299ef6a0c775d5b9f80a2fcebf15d6a47e/migration/sessions/phase-8.5.md#resume) assigned [the follow-up from #208](G15d-support-address.md#support-in-portal). We used [one browser comparison](../../packages/parity/test/portal-support.test.ts) on local Ghost 6.85.0 with SQLite and [Portal 2.72.0](../../packages/parity/portal-fixture.ts) first, then on the Worker with local D1. The owner signed in only to Admin and added an optional Sunday digest. In a separate session a free reader joined by a link captured in the local mailbox.

At 1280 × 800 and 390 × 844 the same subscriber opened a new document for each visit to **Your account**, then chose **Manage → Get help**. The owner saved `harbor+help@example.test` through `PUT /ghost/api/admin/settings/` between the two sets of visits. Each site returned 200 and a fresh Admin read showed both the stored and calculated settings.

| Observation | Ghost and the corrected Worker | Worker at [65d10f2](https://github.com/lukonik/ghostflare/blob/65d10f299ef6a0c775d5b9f80a2fcebf15d6a47e/apps/worker/src/members/account.tsx#L79-L80) |
| --- | --- | --- |
| Default recipient | Both destinations were `mailto:noreply@127.0.0.1`. Help displayed the full address. | Same |
| Custom recipient | Both destinations became `mailto:harbor+help@example.test`. Help showed that address including the plus sign. | Both destinations and the visible address kept the default at both widths. Six assertions failed. |
| Keyboard | Tab reached each link. Shift+Tab left it and Tab returned with visible focus. Each focused link fit the viewport. | Same |
| **Create a new contact** and **Check with your mail provider** | Each instruction showed `test@example.com` before and after the save. | Same |
| Subscriber | Both APIs kept the same free member, email and newsletter ID. Ferry journal stayed selected and Sunday digest stayed off. | Same |

The browser read the destinations without activating them. The local mailbox contained one message for the subscriber and none for the new recipient. The Worker’s private, uncached directory returned both the current support address and the unchanged sender.

## How Portal selects the addresses

- Ghost [loads settings and newsletters](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L1175-L1198) on startup. [Account Home](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/account-home-page.tsx#L37-L49) passes the calculated address to the [footer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/components/account-footer.tsx#L25-L41).
- [Manage](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/components/email-preferences-action.tsx#L24-L71) opens preferences for this subscriber. [Get help](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/newsletter-management.jsx#L235-L250) opens the [receiving FAQ](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/email-receiving-faq.tsx#L16-L126). The [two helpers](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/helpers.js#L734-L772) prefer the calculated support field for contact and the first newsletter’s sender for receipt instructions. This publication uses the default sender. [Upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/utils/helpers.test.js#L549-L646) cover the separate fallbacks.
- The Worker’s [member route](../../apps/worker/src/members/index.ts) passes the publication origin to the [Portal directory](../../apps/worker/src/members/preferences.ts). It uses the [same resolver](../../apps/worker/src/members/support-address.ts) as Admin, Content settings and Source. [Account](../../apps/worker/src/members/account.tsx) reads the resolved value independently of the configured sender. No additional write or schema change was needed.

## Visual review

Independent review matched all eight pairs in `packages/parity/test-results/portal-support/`. The focused link is visible in all 16 captures. The browser assertions check the actual destinations and key sequence.

- Compare `account-default-1280` and `account-custom-390`. The pink outline encloses **Contact support**. Account spacing, icons and control sizes differ. Ghost overlays a blurred publication. The standalone Worker background differs.
- In both `help-custom-390` captures the contact and provider instructions identify the same sender. Ghost has scrolled the heading, Back and close controls out of view. The Worker’s shorter copy fits with these controls visible. At 1280 pixels Ghost’s wider panel puts the address near the lower edge. Its focus outline is rounder.
- Ghost’s [account settings area button](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/email-receiving-faq.tsx#L48-L71) lets a reader open the profile from help. The Worker instead suggests contacting support. Navigation, correcting an address, suppression and the wider Portal layout remain open. No exception was approved.

## Reproduce

Follow the [reference setup and smoke check](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [Portal comparison](../../packages/parity/README.md#check-the-support-address-in-portal). Keep the [separate pinned Comments UI build](../../packages/parity/README.md#compare-a-saved-comment-and-its-author-menu) for the adjacent groups. Run the [first five groups](G15d-view-on-post.md#reproduce) and [next two](G15d-return-last-reply.md#reproduce) plus the groups below on Ghost before the Worker. Use separate disposable publications.

```powershell
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/hidden-only-answer.test.ts test/bulk-suspension.test.ts test/suspension-expiry.test.ts --reporter=verbose
    pnpm parity test/settings-api.test.ts test/settings.test.ts test/support-address.test.ts --reporter=verbose
    pnpm parity test/subscription-readers.test.ts test/member-preferences.test.ts test/member.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Repeat the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [preview and serial Worker checks](G05f-read-more.md#worker-preview-startup).

## Verification

Both sites detected all 28 deliberate differences. Changed mode alters copies of eight destinations, eight return-focus observations, four visible addresses and eight sender instructions. The restored runs passed. Independent code review found no blocker in the settings projection, permissions, cache behavior, subscriber state or assertions.

The pinned reference started, passed the smoke check and stopped. Both frozen installs and builds, typecheck, lint and formatting passed. The client build warned about pnpm settings, the i18next-parser Node range and Vite configuration. The Worker build warned about large chunks. The unconfigured preview passed separately and in the serial suite at its default timeout. All 195 database tests, 132 Worker tests, 25 content comparisons and 354 migration checks passed.

Independent inventory review verified [eight operations](../audit/remediation.mjs) on seven pinned Portal paths. Two operations share the helpers file. Seven are ports. The Worker directory replaces the settings read for this client. Regenerating the [manifest](../manifest.json) twice preserved earlier work and reproduced the same file, with 10,202 paths in 69 groups and six decisions pending. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,274 operations and 129 files.

### Portal startup in the subscription comparison

The first [#108 comparison](G15h-readers.md) timed out after the guest clicked **Sign in** under Paid-members only. A separate retry timed out after the same click under Public. During [escalation](../../docs/adr/0014-track-and-verify-the-port.md#escalation-and-handoff) the subscriber’s **Account** click under Paid-members only also failed to open the expected view. Each failure was on Ghost at the original ten-second heading wait.

The [old test](https://github.com/lukonik/ghostflare/blob/65d10f299ef6a0c775d5b9f80a2fcebf15d6a47e/packages/parity/test/subscription-readers.test.ts#L179-L188) allowed a click as soon as the member response arrived. Ghost [ignores those clicks until initialization succeeds](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/app.jsx#L241-L257). The packaged Portal read settings, tiers and newsletters after the member response. Waiting for the network to settle passed in a diagnostic run. The [revised check](../../packages/parity/test/subscription-readers.test.ts#L179-L205) waits for the four completed reads and a browser frame on the Ghost homepage before clicking. This is a signal for the tested fixture. It does not prove the exact time of initialization. Direct hash visits, the Worker, action assertions and timeouts are unchanged.

Independent review confirmed that the installed Portal 2.72.0 client requests custom member fields only when the feature is enabled. No such request occurred here. The [source at the pin](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/custom-fields.ts#L66-L81) also fetches fields for an ordinary signed-in member. Recheck readiness when changing bundles or enabling custom fields.

The focused Ghost retry passed in 31 seconds, followed by both subscription tests in 45 seconds. To repeat the sensitivity check before the final three-file group, use `pnpm parity test/subscription-readers.test.ts -t "Portal controls, direct links" --mode changed --reporter=verbose` with each site selected. Expect the deliberately changed sign-in switch count to fail.

Ghost and the Worker both rejected the altered count. The restored group passed all four tests on both sites. Across 52 files including the focused support comparison, 124 shared cases passed per site and eight more passed on the Worker. These include [the suspended subscriber’s link](G15d-support-address.md), the default account flow and the existing observations for #131, #155 and #169.

## When no plans are available

The code reviewer identified another use of the same address. On a site without Stripe, [#132](G15d-discussion-prompts.md#review-and-limits) records an extra **Contact support** link on the Worker’s empty plans screen. The [earlier comparison](../../packages/parity/test/discussion-prompts.test.ts#L98-L104) checks visibility separately. Ghost’s [NoPlansAvailableMessage](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/account-plan-page.jsx#L526-L563) contains only the message. The [Worker’s plans screen](../../apps/worker/src/members/account.tsx#L94-L108) shares the account recipient. This comparison did not exercise the custom address on that screen.

Under [G15d](../gaps.md#g15), after #19, #31, #32, #36, #108, #132, #208 and #209, compare a free subscriber opening `#/portal/account/plans` directly and following **Upgrade now** from a public Source article with paid-only comments. Use no Stripe configuration or paid plan. At both widths with the default and custom addresses, check available actions, keyboard focus, dismissal and preserved account state. Inspect any destination without launching a mail client. Keep the two account and help links as controls.

Other sender settings, managed domains, delivery, live updates in open tabs, payment flows, spoken output and [the earlier open decisions](G15d-support-address.md#support-in-portal) remain separate. [Release readiness](../sessions/phase-9.md) stays blocked.

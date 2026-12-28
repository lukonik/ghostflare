# When another subscriber owns the requested address

[Phase 8.5 · #213](https://github.com/lukonik/ghostflare/issues/213) · 28 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 23 · Requires #10, #31 and #212.

**Portal gives the same instruction for both destinations. Only the unused address receives a verification link.** Neither subscriber’s active address changes during these visits.

[Batch 167](https://github.com/lukonik/ghostflare/blob/c8dedd13a3c0a0a9218862916a5654cf28cb1cb5/migration/sessions/phase-8.5.md#resume) assigned [the occupied address comparison](G16a-email-change.md#an-address-already-in-use). We used Ghost 6.85.0 with SQLite, Source 1.7.7 and Portal 2.72.0 first, then the local Worker with D1. The Worker already implements this branch in [requestEmailChange](../../apps/worker/src/members/index.ts). The changes cover verification and evidence.

## What the two subscribers saw

The [eight cases](../../packages/parity/test/email-occupied.test.ts) use a fresh publication per route, width and destination. Each has three separate Chrome contexts. The owner signs in to Admin. Two unnamed free subscribers sign up using a local mailbox with distinct synthetic addresses. The first keeps only the default newsletter. The second selects only **Sunday digest**.

At 1280 × 800 and 390 × 844 the first reader opens **Edit** on Account Home or **Manage → Get help → account settings area**. The reader enters either the second subscriber’s exact address or an unused address and chooses **Save**.

| Observation on Ghost and the Worker | Second subscriber’s address | Unused address |
| --- | --- | --- |
| Profile PUT, identity GET and email POST | 200, 200, 201 with `Created.` | 200, 200, 201 with `Created.` |
| Account Home after Save | Original address and **Check your inbox to verify email update** | Original address and the same notice |
| Local messages after the two signups | No further message | One `updateEmail` message to the unused address |
| Reopen both accounts after the notice disappears | No notice on either Home. Both profiles retain their addresses and selections. | No notice on either Home. Both profiles retain their addresses and selections. |

The [shared Save check](../../packages/parity/portal-email.ts) verifies the blank profile body, request sequence, current identity and proposed email. It reads a copy of the email response and returns the original response to Portal. The [ordinary change comparison](G16a-email-change.md) follows the link. In this comparison the unused address stays unconfirmed.

Before saving, after saving and after fresh visits, each signed identity matched its own active address. The member UUIDs and Admin IDs stayed distinct and unchanged. Both profiles retained free status, no paid subscriptions and the expected newsletter IDs. Admin found one member per original address and none at the unused address. Each reader received 403 on the staff self lookup. The owner retained the same staff ID and email and had no member session. We checked every message addressed to the three local inboxes and every captured member link. Separate staff notifications are outside these counts.

## Source and review

- The pinned [repository lookup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/repositories/member-repository.js#L465-L480) resolves the destination separately from the requester. [MemberController](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/controllers/member-controller.js#L71-L100) returns before sending if the destination belongs to a different member. The Worker checks the owner through Better Auth. The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members/send-magic-link.test.js#L591-L619) also exercise other spellings. This comparison uses exact addresses only.
- The [Portal client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L646-L671) accepts the successful response. The [profile action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L1100-L1140) and [Worker Portal](../../apps/worker/src/members/portal.tsx) both return to Account Home with the inbox instruction. [Request timing and the additional member identifier](G16a-email-change.md#visual-review-and-limits) remain separate.

Independent code review found that the initial check waited for the notice to disappear but could miss it returning on a fresh Account Home. The revised test checks both readers’ Home screens before opening Edit. Changed mode makes the notice appear in both observations. Re-review confirmed the correction and found no remaining blocker in the shared checks.

### Visual comparison

Independent review covered 32 pairs in `packages/parity/test-results/email-occupied/`. Labels, controls, notice wording and newsletter choices agreed across sites. On the first run the `pending`, `requester` and `peer` screenshots matched byte for byte across destinations and entry points at each width within each site. The `typed` screenshots showed the intended addresses.

After the review correction, 61 of 64 captures matched the first run byte for byte. The reviewer rechecked the three changed Ghost captures at 1280 pixels. In `typed-occupied-account`, `pending-occupied-account` and `peer-unused-account`, the panel’s left edge moved from 370 to 400 pixels, aligning with the Worker. A white strip on the right disappeared. The same content stayed visible. This variation within Ghost limits comparisons of exact positions.

- In `typed-occupied-account-390` the Worker showed a pink focus ring around Email and Ghost showed a gray border. Both widths showed that difference. Font weights and vertical spacing also differ, including the height of the preference rows in `requester-occupied-account-390`.
- In `pending-occupied-account-1280` the Worker’s Emails row was gray and Ghost’s was white. The Worker’s standalone Portal backdrop differs from Ghost’s Source homepage. On phones the notice covered the upper part of the avatar on both sites.

The comparison covers these interaction states. It leaves wider Portal layout, keyboard order, transition timing and the page behind the dialog open.

## Reproduce

Use the [reference pin and smoke checks](../../docs/reference.md), [workspace build](../../docs/workspace.md) and [occupied address commands](../../packages/parity/README.md#compare-an-occupied-address-with-an-unused-one). Run the [ordinary verification comparison](../../packages/parity/README.md#verify-a-new-member-email-address) in both modes as well. Repeat the [adjacent groups](G16a-email-change.md#reproduce) with the pinned Comments UI, [database and migration checks](G15d-comment-sorting.md#reproduce) and [serial Worker checks](G05f-read-more.md#worker-preview-startup).

## Verification

The first version detected 56 deliberately altered observations per site. After review, each site detected 72 across eight cases, including 16 incorrect notice states on reopening. All eight cases passed after restoration. The four [ordinary changes](G16a-email-change.md) detected 24 deliberate differences and passed again on each site.

Across 60 files, 146 shared cases passed on each site. The Worker also passed the eight cases skipped on Ghost. We matched the passing test names and counted each case once, excluding changed runs. The comparisons include #10, #31, #105, #108 and #208–212. The site-specific observations on #131, #155 and #169 still require maintainer decisions.

- The first 12-file Worker discussion run marked 19 cases as passed but reported an unhandled Playwright “Route is already handled” error during [comment sorting](../../packages/parity/test/comment-sorting.test.ts). We rejected that run. The unchanged group passed all 19 without errors on retry. [Batch 167](G16a-email-change.md#verification) recorded the same intermittent problem. Independent diagnosis identified a possible interaction between one-shot page handlers and the context route. The exact trigger remains unconfirmed.
- A local PowerShell wrapper expanded a single test path into characters. All 13 Ghost moderation cases passed before the runner continued into unrelated files. The extra legacy hidden web button case failed an equality check on Ghost. We stopped the broad run after fixture shutdown and verified that case alone with `pnpm parity test/web-button-visibility.test.ts -t "legacy hidden web buttons" --reporter=verbose`. It passed unchanged. We excluded the broad run and extra case from the totals and repeated all 13 moderation cases on Ghost and the Worker in three disjoint groups. No assertions or timeouts changed.
- The reference pin, startup, smoke check and shutdown passed. Both frozen installs and builds passed, as did typecheck, lint, formatting, the Worker preview, 195 database tests, 140 Worker tests and 25 content comparisons. Warnings included large chunks and upstream pnpm and Vite configuration compatibility.
- Independent inventory review confirmed four operations on four pinned paths, three ports and one replacement. Removing the two assignments and their supporting records restored the prior manifest in memory. Regeneration retained 10,202 paths in 69 groups, with no missing or duplicate paths and six classification decisions pending. All 358 migration checks and the release audit index passed. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,319 operations and 133 comparison files.

## Signing out after confirmation

The [G16a audit](../audit/follow-ups.md#g16--account-and-subscription-screens) calls for sign-out, identity and active address checks. The [existing sign-out case](../../packages/parity/test/member-portal.test.ts) keeps the original email. [#212](G16a-email-change.md) ends with the subscriber signed in at the new address.

After #10, #31, #212 and #213, compare signing out from Account Home after confirming a fresh address, then signing back in through Portal at the new address using isolated local mail. Use an independent owner, a free subscriber with a known newsletter selection and both widths. Check the [footer action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/components/account-footer.tsx#L18-L23), [DELETE request and return destination](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L574-L593), fresh guest and returning member views, member and Admin identities, newsletter choices and staff continuity. Ghost sends `all: false`. The [Worker](../../apps/worker/src/members/portal.tsx) currently sends a member header without that body. Preserve the existing account switch protection. Compare behavior before changing the application.

Keep case variants, collation, other browsers, all-device sign-out, invalid codes, expiry, simultaneous requests, intervening writes, suppression, paid accounts and delivery failures separate. No exception approved. Leave [#45](../sessions/phase-9.md) open.

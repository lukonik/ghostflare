# First visit to an expired email-change link

[Phase 8.5 · #227](https://github.com/lukonik/ghostflare/issues/227) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 12, 15, 17, 19, 20 and 23 · Requires #10, #31, #222, #223, #224, #225 and #226.

**An expired email change leaves the subscriber signed in at the original address.** Ghost returned the subscriber to the homepage with an invalid link warning. The [starting Worker](https://github.com/lukonik/ghostflare/commit/5ec873d325c64c533391be8508903c4d424186cf) returned HTTP 400 on the verification URL. The Worker now gives the same warning for an expired, unused request that is still on file and otherwise valid. A new request for the proposed address succeeded.

[Batch 181](https://github.com/lukonik/ghostflare/blob/5ec873d325c64c533391be8508903c4d424186cf/migration/sessions/phase-8.5.md#resume) assigned [the first visit after expiry](G16a-email-browsers.md#expiry-of-an-unused-verification-link). The [shared comparison](../../packages/parity/test/email-expiry.test.ts) uses a free subscriber and a separate staff owner. Each publication starts with a members-only article and Sunday digest as the subscriber’s only newsletter.

## What the subscriber sees

| Visit | Response and destination | Homepage feedback | Address on reopening Account Home |
| --- | --- | --- | --- |
| Fresh request, first visit | 302 to `/?action=updateEmail&success=true`, then 200 | Success! Your email is updated. | New |
| Unused request, first visit after 25 hours | 302 to `/?action=updateEmail&errorCode=TOKEN_EXPIRED&success=false`, then 200 | Could not update email! Invalid link. | Original |
| Another request from the same account after expiry | 302 to `/?action=updateEmail&success=true`, then 200 | Success! Your email is updated. | New |

Both Ghost clients and the corrected Worker agreed on all three outcomes. Each request saved the empty profile edit and then sent a separate verification request. The original inbox received the signup message. Only the proposed inbox received verification mail, once for the fresh visit and twice in the expiry and recovery visit. The comparison keeps each link unchanged in memory, checks that the new link is distinct and follows it in the requesting browser.

The fresh visit checks the account before the request, while pending and after confirmation. The second visit adds checks after advancing the clock, after refusal and while the replacement is pending. At all nine stages the same reader saw the full article. Anonymous requests kept the preview. On the Worker, the [article comparison](../../packages/parity/subscriber-browsers.ts) verified cache bypass and no-store on signed-in reads and a warm hit on a second instance for the anonymous preview.

The [identity and entitlement checks](../../packages/parity/member-helpers.ts) verified each publication’s signed responses, the current address, free status and lack of paid tiers. Admin showed the same member ID and UUID under the active address alone. The profile and Manage retained Sunday digest, left the default newsletter off and kept comment notifications on. The reader received 403 for the staff profile. The owner retained the original staff identity and had no member session or entitlements.

## Why the Worker returned 400

- Ghost [sets a 24-hour lifetime](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/api.js#L35-L36). The [provider](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/single-use-token-provider.js#L436-L446) checks total elapsed time separately from [time since first use](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/services/members/single-use-token-provider.test.js#L387-L405). Its [middleware](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/middleware.js#L465-L570) carries the action and error code to the homepage and drops the verification credential.
- The [Worker sets the same lifetime](../../apps/worker/src/members/index.ts#L258-L263). The [conditional D1 write](../../packages/database/src/members.ts#L90-L122) returns no value after expiry. Previously every failed email-change lookup led to the same bad request. Now the [handler](../../apps/worker/src/members/index.ts#L406-L439) checks for an unused, expired record after a failed lookup, validates the stored change and reuses the [account and destination checks](../../packages/database/src/members.ts#L598-L655) in a read. It returns a private, non-cacheable redirect without writing the address or issuing cookies. Confirmation still checks eligibility, member version and destination in the write itself.
- Portal [requests verification](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L880-L911) and [chooses the notification](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/notification.jsx#L95-L98). The [Source script](../../apps/worker/src/source/source.js#L35-L59) now shows the [red warning](../../apps/worker/src/members/email-notice.css) on expiry. Reopening [Account Home and Manage](../../apps/worker/src/members/account.tsx#L249-L408) reads the saved choices again.

### Cleanup limit

The [cleanup step](../../packages/database/src/members.ts#L141-L157) can remove an expired record when [another reader requests a link](../../apps/worker/src/members/index.ts#L111) or [a new email change starts](../../apps/worker/src/members/index.ts#L203). After removal, the Worker cannot establish why the lookup failed. It still returns 400. The isolated visit above has no intervening issuance. The [Worker tests](../../apps/worker/test/member-email.test.ts#L328-L393) cover the retained request, a pruned request and separate refusals for unknown, ambiguous, used and stale requests. No change to retention, identity checks or acceptance of credentials. The cross-reader cleanup case remains open.

## Reproduce

Run the [pin and reference smoke checks](../../docs/reference.md), [workspace build](../../docs/workspace.md) and [two visits](../../packages/parity/README.md#compare-expiry-of-an-unused-email-change-link) on Ghost 6.85.0 with SQLite and Source 1.7.7 first. Use packaged Portal 2.72.0 and a build from the pinned checkout, followed by the built Worker with local D1. Keep local mail, credentials, links, codes, signed responses, logs and captures private.

The [Ghost clock](../../packages/parity/ghost-clock.cjs) advances through the existing container socket with no scheduled deliveries. The [Miniflare fixture](../../packages/parity/worker-target.ts) loads an [in-memory entry point](../../packages/parity/member-clock.mjs) only for these publications and sets the application clock on both instances. The browser and host clocks, stored deadlines and built application remain untouched. This tests the first visit well beyond the deadline. Exact boundary timing, concurrent changes, other browsers, repeat visits, paid memberships and delivery remain separate.

Run `pnpm --filter @ghostflare/worker exec vitest run test/member-email.test.ts --maxWorkers=1`. Repeat [the earlier comparisons](G16a-email-browsers.md#reproduce), including `pnpm parity test/email-browsers.test.ts --reporter=verbose` on all three clients, the [serial Worker checks](G05f-read-more.md#worker-preview-startup) and [database, content and migration checks](G15d-comment-sorting.md#reproduce).

## Verification and review

Changed mode alters only observations in memory. Each stage contributes ten differences from the article HTML, six signed entitlement fields, the owner’s empty entitlement response, the saved address and the mail list. Each request adds two for the response and inbox notice. Each link visit adds five for the destination, feedback and three preferences. The three stages of the fresh visit caught 37 differences. The six stages of expiry and recovery caught 74. Each client detected **111 differences** and passed both restored visits.

Independent review verified the 400 on the original Worker, both restored outcomes on each client, the expiry guard, separate owner and unchanged confirmation safeguards. It identified the cleanup limit above. Removing only #227’s seven ports and three replacements reproduced the entire previous manifest.

Ghost and the Worker each passed **92 shared cases across 31 files** matched by file and test name. The Worker passed six additional cases. The source-built Portal matched all 26 corresponding visits. These runs cover #10, #31, #32, #105, #108 and #208–227. The [unsuccessful confirmation](G16a-email-pending-signout.md#verification-and-limits) from #222 did not recur. Its cause and the separate mailbox decoding observation remain open. The observations on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision) still need maintainer decisions.

An early PowerShell invocation split the single filename into individual characters and selected an unrelated test. We stopped that run, removed its disposable Compose project and passed the filename as one argument for the scoped checks. Vite warned about large chunks during the successful build.

The reference pin, startup, smoke and shutdown passed. Frozen installs and builds for the workspace, Comments UI and Portal passed along with typecheck, lint, formatting, all 195 serial database tests, 165 serial Worker tests and 25 content comparisons. The unconfigured preview took 3.754 seconds with the diagnostic allowance, 3.670 seconds alone at the default timeout and 2.874 seconds in the full suite.

All 376 migration checks passed. Repeated generation retained 10,202 paths in 69 groups with six decisions pending. Independent inventory review checked ten unique operations against the pin and their targets. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,443 operations and 142 comparison files.

### Visual review

The independent reviewer compared all 21 sets of desktop captures in `packages/parity/test-results/email-expiry/` at 1280 × 720. The seven fresh and 14 expiry and recovery views per client include three inbox notices and three homepage results. The feedback, active addresses and choices agreed. In `expired-refused-feedback`, the red warning and text agree, with small differences in spacing and the close icon.

The [earlier visual limits](G16a-email-browsers.md#visual-limits) remain open.

- The Worker has a different backdrop and no Portal badge in `expired-refused-account` and `expired-refused-choices`. The inbox notice captures place the Ghost dialogs about 30 pixels farther left. A screenshot during the transition cannot establish lasting displacement.
- In eight of nine Worker article captures the discussion composer occupies the area where Ghost shows the social links and footer. The Ghost fixture has no local discussion client. The Worker’s `expired-recovered-article` still shows loading at capture time.

The desktop frames do not establish mobile layout, keyboard focus or exact transition timing.

## Expiry of an unused sign-in code

The [G16a proposal](../audit/follow-ups.md#g16--account-and-subscription-screens) also covers one-time codes. The [existing sign-in comparison](G16a-email-code.md) checks a fresh code. [Correction](G16a-email-correction.md) and [dismissal](G16a-email-dismissal.md) cover a mistake. Ghost [checks the total lifetime on code use](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/services/members/single-use-token-provider.test.js#L619-L632). The subscriber’s first entry after that lifetime still needs a paired browser comparison.

Continue G16a after #10, #31, #212–217 and #227. Use [the same account visit](../../packages/parity/test/email-signout.test.ts) on Ghost 6.85.0 first and then the Worker. On separate disposable publications, confirm the new address, sign out, request normal sign-in from Account Home and compare immediate entry with first entry of the unused code after 25 hours. Use only isolated mail, the test clock and the subscriber’s own unchanged message. Check the form, visible response, destination, guest or member state, active address, saved choices, inboxes and independent owner. Check recovery with a newly requested code. Preserve the [email-change expiry comparison](../../packages/parity/test/email-expiry.test.ts) and all identity and access safeguards. Keep credentials and captures private. Leave exact boundaries, repeated use, cleanup, simultaneous changes, delivery, paid accounts and [#45](../sessions/phase-9.md) separate. No exception approved.

# Confirm an email change in two browsers

[Phase 8.5 · #226](https://github.com/lukonik/ghostflare/issues/226) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 12, 15, 17, 19, 20 and 23 · Requires #10, #31, #222, #223, #224 and #225.

[Batch 180](https://github.com/lukonik/ghostflare/blob/80b5567ae2e52640a66ee7d64bebb7b3c4e505c6/migration/sessions/phase-8.5.md#resume) assigned [pending email changes in two browsers](G16a-browser-signout.md#pending-email-changes-in-two-browsers). The [shared comparison](../../packages/parity/test/email-browsers.test.ts) follows one free subscriber across two independent Chrome contexts. The first browser requests a new address in Portal and opens the verification link from the new inbox. The second browser only reads the publication.

## What each reader sees

At the start and after the request, both browsers see the full article and the original address. The inbox notice appears in the first browser. The new address takes effect only when the subscriber follows the original link.

| Action before confirmation | First browser just before confirmation | Second browser just before confirmation | First browser after confirmation | Second browser after confirmation |
| --- | --- | --- | --- | --- |
| Stay signed in | Original address | Original address | New address | New address |
| Sign out on Account Home | Guest | Original address | New address | New address |
| Sign out on all devices | Guest | Guest | New address | Guest |

**Signing out everywhere leaves the verification link usable in the first browser. The second browser stays signed out.** The direct all-device request sends `{"all":true}` to `DELETE /members/api/session/` and receives an empty 204. Ordinary Portal sign-out sends `{"all":false}` and returns to guest navigation. All three confirmations return a 302 to the publication homepage with a success notice.

The [browser fixture](../../packages/parity/subscriber-browsers.ts) visits the same warm article in the second browser before making account requests there. A signed-in reader gets the full article. A guest gets the introduction, Subscribe now and Sign in. Each check covers raw HTML, DOM and visible text. Separate anonymous reads keep the preview. On the Worker a second instance reports warm hits and the signed-in reads bypass the public cache.

At each of four stages the comparison checks both subscriber browsers, the unrelated reader and the staff-only owner. That makes 48 checks per site across three fresh publications. The [profile, identity and entitlement checks](../../packages/parity/member-helpers.ts) use the current address and the same member UUID. Signed-in readers remain free with no paid access or active tier. Guest and staff-only member reads return 204. Only the owner can read the staff profile. The unrelated subscriber keeps the full article and no newsletters.

The owner sees exactly two saved members with the same IDs and preferences throughout. The subscriber keeps Sunday digest alone and comment notifications on. Reopening Account Home and Manage in each signed-in subscriber browser confirms the new address and all three choices. The isolated inboxes contain three initial sign-in messages and just one verification message to the new address.

## Reproduce

Run the [reference checks](../../docs/reference.md), [workspace build](../../docs/workspace.md) and [three browser visits](../../packages/parity/README.md#confirm-an-email-change-in-two-browsers) on Ghost 6.85.0 with SQLite and Source 1.7.7 first. Repeat with source-built Portal 2.72.0 and the built Worker with local D1. Use fresh publications on loopback and keep captures, links, signed responses and logs private.

Repeat the [adjacent checks](G16a-browser-signout.md#reproduce), including [the four sign-out choices](../../packages/parity/README.md#compare-member-sign-out-across-browsers), [single-browser confirmation](../../packages/parity/README.md#sign-out-before-confirming-a-new-email), [tier changes](G16a-tier-entitlements.md) and the [earlier edits](G16a-email-pending-signout.md#reproduce). Use [serial Worker checks](G05f-read-more.md#worker-preview-startup) and the [database, content and migration checks](G15d-comment-sorting.md#reproduce).

## Source and target

- Portal [requests the new address](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L880-L911) and [signs out](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L128-L146) separately. The Worker keeps the [profile write and verification request](../../apps/worker/src/members/portal.tsx#L371-L414) distinct. Its [sign-out control](../../apps/worker/src/members/portal.tsx#L422-L440) retains the displayed account check.
- The [Account Home row](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx#L53-L80) and [newsletter and comment controls](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/newsletter-management.jsx#L55-L138) read the saved profile. The [Worker account screens](../../apps/worker/src/members/account.tsx#L249-L408) do the same.
- Ghost [ends sessions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-ssr.js#L291-L300) separately from [updating the existing member](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/members-api.js#L321-L334). Its [identity and entitlement reads](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/members-api.js#L413-L455) resolve the current member. The [upstream sign-out test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-frontend/members.test.js#L770-L830) and [email update test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/services/members/members-api/members-api.test.js#L366-L387) cover the steps separately.
- Ghost [redirects after confirmation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/middleware.js#L538-L550) and [loads the reader for Source](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/web/site.js#L138-L142). The Worker [deletes selected sessions](../../apps/worker/src/members/index.ts#L492-L515), [checks the pending address change in D1](../../packages/database/src/members.ts#L613-L642) and [signs in the confirming reader](../../apps/worker/src/members/index.ts#L404-L445). It resolves the [current reader](../../apps/worker/src/members/session.ts#L121-L130) for [article access](../../apps/worker/src/posts/public.ts#L440-L453).

## Verification and review

The changed mode alters disposable observations in memory. Each visit changes 16 article bodies, 16 member UUIDs or absences, eight Admin subscription flags and four mail lists. Each signed entitlement contributes six changes and each empty response contributes one. The other differences cover the confirmation request, inbox notice, redirect, write count, three settings per signed-in browser and the two extra Portal sign-out checks.

| Visit | Signed and empty entitlements | Entitlement differences | Article, identity, Admin and mail | Other differences | Total |
| --- | --- | --- | --- | --- | --- |
| Stay signed in | 12 signed, 4 empty | 76 | 44 | 10 | 130 |
| Portal sign-out | 11 signed, 5 empty | 71 | 44 | 12 | 127 |
| All-device sign-out | 9 signed, 7 empty | 61 | 44 | 7 | 112 |

Ghost with packaged Portal, Ghost with source-built Portal and the Worker each caught **369 deliberate differences** and passed all three restored visits. The [Worker on the starting revision](https://github.com/lukonik/ghostflare/commit/80b5567ae2e52640a66ee7d64bebb7b3c4e505c6) already matched. No runtime change. Independent code review checked the original message, the four viewer states, the article-first order, the saved IDs and the unchanged [sign-out scenarios](G16a-browser-signout.md).

Both publications still detected 320 differences across the four sign-out choices and 121 in the tier comparison. The additional source-built Portal sign-out control caught 84. Both Portal builds and the Worker each detected 194 changes in the single-browser comparison and passed four restored visits. The [unsuccessful confirmation](G16a-email-pending-signout.md#verification-and-limits) from #222 did not recur. Its cause and the separate mailbox decoding observation remain open.

Across 30 files, the two sites passed the same **90 cases** by file and test name. The Worker passed six more. The source-built Portal matched all 24 corresponding visits. These checks cover #10, #31, #32, #105, #108 and #208–226. The observations on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision) still require maintainer decisions.

The reference pin, startup, smoke and shutdown passed. Frozen installs and builds for the workspace, Comments UI and Portal passed, as did typecheck, lint, formatting, 25 content comparisons and 163 serial Worker tests. The unconfigured preview passed in the suite at 4.617 seconds. Two isolated runs exceeded the default five seconds. An independent [offline reproduction](G05f-read-more.md#worker-preview-startup) took 6.259 seconds with the diagnostic allowance and 4.954 seconds at the default timeout after warming the compile cache. The homepage returned 200 and unconfigured Admin setup returned 503. Timing remains variable.

Two database runs under concurrent browser load each passed 193 of 195 tests. The author migration exceeded five seconds both times. The tier comparison timed out on the post first and the page on the serial retry. Independent review found timeout reports without assertion or SQL errors. After the browser runs finished, all 11 cases in the affected files and then all 195 tests passed serially at the default timeout. Run `pnpm --filter @ghostflare/database test test/author-migration.test.ts test/tiers.test.ts --maxWorkers=1` followed by `pnpm --filter @ghostflare/database test --maxWorkers=1`.

Independent inventory review verified four ports and three replacements across seven pinned paths. Removing only #226 reproduced the previous manifest, including all 1,785 operations. Repeated generation retained 10,202 paths in 69 groups with six decisions pending. All 374 migration checks passed. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,433 operations and 141 comparison files.

### Visual limits

Independent review covered all 41 matching desktop views per client in `packages/parity/test-results/email-browsers/` at 1280 × 720. Each set has 14 views for staying signed in, 15 for ordinary sign-out and 12 for all-device sign-out. The second browser remains a guest in the last case, so only the first browser reopens Account Home and Manage.

- The guest preview and actions agree in `all-ready-first`. In `stay-before-first` the Worker’s discussion composer takes the place of the visible footer and social links on Ghost. One Worker capture, `stay-pending-first`, still shows the loading message. The Ghost fixture has no local discussion client.
- In `stay-account-first` and `stay-choices-first` both sites show the confirmed address and the same choices. The Worker shows a different background behind the dialog and lacks the Powered by Ghost badge. Icon spacing, typography and switch positions differ slightly. The [earlier backdrop comparison](G16a-browser-signout.md#visual-limits) remains open.
- The notice and success text agree. The packaged `stay-notice` capture shows a shifted, partially clipped dialog compared with the pinned build and the packaged `portal-notice` view. Capture timing varies. These frames do not establish a persistent clipping difference.

The automated checks cover the unrelated reader and owner. The screenshots cover the two subscriber contexts. Mobile presentation, focus, live updates to open tabs and simultaneous changes remain separate. No exception approved.

## Expiry of an unused verification link

The [G16a audit](../audit/follow-ups.md#g16--account-and-subscription-screens) calls for expiry evidence. All three visits above use a fresh link. Ghost configures a [24-hour lifetime](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/api.js#L35-L36) and [checks elapsed time](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/single-use-token-provider.js#L436-L446). The Worker [sets the deadline](../../apps/worker/src/members/index.ts#L260) and [checks it in D1](../../packages/database/src/members.ts#L90-L110). The current browser comparisons do not show what happens when a subscriber opens an unused address-change link after that time.

Continue G16a after #10, #31 and #222–226. On separate local publications compare a fresh confirmation and the first visit to an expired email-change link from the same signed-in free subscriber. Use isolated mail and a test-only clock. Keep the original message and link unchanged. Check the response, destination, visible feedback, active address, identity, entitlements, warm article, saved preferences, inboxes and independent owner. Verify that a new request can complete after expiry. Keep exact boundary timing, other browsers, replay, code expiry, simultaneous changes, delivery and paid accounts separate. Do not relax any safeguard or approve a difference. Leave [#45](../sessions/phase-9.md) open.

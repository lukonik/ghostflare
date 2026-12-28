# Member entitlements across complimentary tier changes

[Phase 8.5 · #224](https://github.com/lukonik/ghostflare/issues/224) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 12, 15, 17–20 and 23 · Requires #10, #31, #32 and #223.

[Batch 178](https://github.com/lukonik/ghostflare/blob/149fd17dcc9984d75de7ea6075fdf12612567c84/migration/sessions/phase-8.5.md#resume) assigned the [nonempty tier comparison](G16a-email-entitlements.md#complimentary-tier-changes). The [original fixture](../../packages/parity/test/tier-access.test.ts) used the Admin and member APIs, Source and the keyed Content API. It now also reads `GET /members/api/entitlements` from five separate browser contexts at each step.

**Ghost and the Worker agreed on all 30 reads.** The next request reflected each grant, switch and revocation without another sign-in. Removing one reader’s grant left the other reader on the shared tier. The Worker at 149fd17 already matched. This change adds coverage and shares the verifier with [#223](G16a-email-entitlements.md).

## Who has access

The owner creates Harbor Pass and Channel Pass. One post requires Harbor Pass and another accepts any paid tier. Each reader signs in once by a local email link. The same three readers stay signed in through five changes. The guest and the staff-only owner never sign in as members.

| Owner action | Initially free reader | Harbor reader | Channel reader |
| --- | --- | --- | --- |
| Initial assignments | Free | Harbor | Channel |
| Grant Harbor to the first reader | Harbor | Harbor | Channel |
| Remove that grant | Free | Harbor | Channel |
| Switch the second reader to Channel | Free | Channel | Channel |
| Revoke the second reader’s access | Free | Free | Channel |
| Grant Harbor to the first reader again | Harbor | Free | Channel |

**Free** means `paid: false` with an empty active tier list. **Harbor** and **Channel** mean `paid: true` with exactly the corresponding ID returned when the owner created the tier. The charge is zero. Each grant appears as one active Complimentary subscription with no end date and status `comped` on the member. A free reader has no subscriptions. The switch changes the ID while the paid flag stays true. The third reader keeps Channel even when the second reader leaves it.

The expected state comes from the owner’s edits. At every step the comparison checks the complete Admin listing by member ID, the individual profiles and the independent signed responses. The owner retains staff access. Every reader receives 403 on the staff lookup. The [shared verifier](../../packages/parity/member-helpers.ts) checks the signature against that publication’s public keys, issuer, audience, exact fields, stable address and UUID, a fresh identifier, the `members:entitlements:read` scope and a 300-second lifetime. Each signed read returns 200. The guest and owner each receive 204 with zero body bytes. Neither status has a Content-Type header. Worker responses carry `no-store`.

## Reproduce

Run the [reference checks](../../docs/reference.md), [frozen workspace build](../../docs/workspace.md) and [tier comparisons](../../packages/parity/README.md#compare-paid-tiers-and-access). Keep all mail, links, signed responses, credentials and logs private. The reference runs Ghost 6.85.0 with SQLite and Source 1.7.7. Its [existing local preload](../../packages/parity/ghost-complimentary-tiers.cjs) reports provider readiness only during product updates with no Stripe client. This lets Ghost compute member status. The Worker uses local D1. Neither publication contacts a payment provider.

Use the [email confirmation checks](../../packages/parity/README.md#sign-out-before-confirming-a-new-email) with packaged and source-built Portal 2.72.0 and the Worker. Also repeat [the adjacent groups](G16a-email-signout.md#reproduce) and [intervening edits](G16a-email-pending-signout.md#reproduce). Run files that use the same port in sequence. See the [serial Worker checks](G05f-read-more.md#worker-preview-startup) and [database, content and migration checks](G15d-comment-sorting.md#reproduce).

## Source and target

The pinned [member repository](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/repositories/member-repository.js#L855-L971) compares the previous and incoming products. The [subscription mapper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/services/member-bread-service.js#L126-L217) represents a permanent complimentary grant as an active subscription. On each [session read](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-ssr.js#L354-L365), the [member API](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/members-api.js#L422-L460) derives paid access from status and distinct tier IDs from active subscriptions. The [token service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/services/token-service.js#L40-L64) signs those values. See the [HTTP checks](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-frontend/members.test.js#L117-L134) and [signing tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/services/members/members-api/services/token-service.test.js#L42-L103).

On the Worker, [setMemberTiers](../../packages/database/src/members.ts#L502-L533) applies the [grant or removal](../../packages/database/src/tiers.ts#L188-L201) for the selected member. The [profile](../../packages/database/src/members.ts#L380-L423) supplies the status and active tiers to the [subscription projection](../../apps/worker/src/members/subscriptions.ts) and the [entitlement route](../../apps/worker/src/members/index.ts#L480-L488). The [signer](../../apps/worker/src/members/session.ts#L190-L199) uses the current profile on every read.

## Verification and review

Ghost passed both access cases first. In changed mode both sites caught **121 differences**. For each of the 18 signed reads the test substituted an incorrect address, UUID, scope, lifetime, paid flag and tier list. It changed 12 empty body lengths and inserted one stale paid paragraph after revocation. The assertions collect all failures before ending the visit. The publications and stored data stay unchanged. Both restored access cases passed on each site.

The Harbor article showed its full body only to a Harbor reader. Both tiers allowed the paid article. The guest always saw a preview. Anonymous reads stayed restricted after each change, including the brief shared grant and its removal. The Worker’s second instance confirmed anonymous cache hits and bypasses for the personalized reads. Keyed Content API browse and slug reads kept both protected paragraphs out of the responses even with a member cookie. After a separate public article became restricted, the previously visible paragraph disappeared from the warm homepage, permalink, feed and API results. The preview remained.

Independent code review verified the expected states, all 121 controls, staff isolation and the original free subscriber checks. Of the 18 signed reads, 12 carried one complimentary tier and six were free.

The [free subscriber comparison](G16a-email-entitlements.md) still caught all 194 deliberate differences on each of the two Ghost clients and the Worker. Each passed four restored visits. The [unsuccessful confirmation](G16a-email-pending-signout.md#verification-and-limits) from #222 did not recur. Its cause and the separate mailbox decoding observation remain open.

Across 27 files, Ghost and the Worker each passed 82 shared cases matched by file and test name. The Worker also passed the six cases skipped on Ghost. These runs include #10, #31, #32, #105, #108 and #208–223. The observations on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision) still need maintainer decisions.

The reference pin, startup, smoke check and shutdown passed. Frozen workspace, Comments UI and Portal installs and builds passed. Typecheck, lint, formatting, 195 database tests, 163 serial Worker tests and 25 content comparisons passed. The Worker total includes all 29 member email tests, including checks for account switching and address reassignment.

The unconfigured Worker preview exceeded the default five seconds twice in standalone runs and once during independent investigation under load. In the complete suite the preview passed in 4.68 seconds at the default limit. Under lower load with an offline compile cache, the independent warmup took 3.77 seconds and the standalone default run passed in 3.13 seconds. Both checks verified the homepage returned 200 and unconfigured Admin setup returned 503. Startup time remains variable.

Independent inventory review confirmed five operations on five pinned paths. Removing this assignment in memory reproduced the previous manifest and all 1,772 earlier operations. Repeated generation retained 10,202 paths in 69 groups with six decisions pending. All 370 migration checks passed. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,418 operations and 139 comparison files. This batch extends existing files.

An independent visual reviewer checked all 28 Source pairs at 1280 × 800 and 390 × 844 and both desktop Admin pairs. The visible teaser, full paragraph and actions agreed. The captures also show the following limits.

- On all 12 full-article pairs the Worker shows a discussion composer that shifts **Read More** down. The tier fixture blocks remote assets and supplies no local discussion client on Ghost. Some Ghost views also show a missing **Coming soon** image. Compare `matching-tiers-390`, `granted-paid-1280` and `free-paid-1280` under `test-results/tier-access/`. A separate [discussion fixture](../../packages/parity/README.md#compare-a-saved-comment-and-its-author-menu) loads the local client.
- Under `test-results/tier-admin/`, the `new` pair shows a two-column Ghost dialog with a preview, trial and welcome controls. The Worker shows one column without those controls. The `selection` pair shows Harbor selected with a chip on Ghost and a checkbox on the Worker. The Worker lacks visible URL, date and excerpt fields. The [Admin comparison](../../packages/parity/test/tier-admin.test.ts) supplies placeholder settings on Ghost to expose Add tier. These [earlier differences](../gaps.md#g16) remain open. Static images do not establish focus order.

## Sign-out across browsers

The [G16a proposal](../audit/follow-ups.md#g16--account-and-subscription-screens) covers account sessions and sign-out. The current tier comparison gives each reader one browser. [Ordinary sign-out](G16a-email-signout.md) sends `all: false`. Ghost’s [session tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-frontend/members.test.js#L770-L830) also exercise the default and all-device choices. Its [session service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-ssr.js#L279-L301) distinguishes those choices. The [Worker](../../apps/worker/src/members/index.ts#L492-L515) has separate paths for ending one or all member sessions. The effect on a second independently signed-in browser still needs comparison.

Continue G16a after #10, #31, #214, #222, #223 and #224. Compare the default, explicit single-session and all-device sign-outs on separate local publications. Sign the same free subscriber in independently in two browser contexts by local mail. Include a different subscriber and a staff-only owner. Check the member profile, identity, entitlements and warm members-only article in each context before and after sign-out. Verify the saved Admin records and preferences, reader and owner isolation, and return through a new sign-in. Keep the ordinary Portal flow as a control. Use only the public client actions and locally issued sign-ins. Keep any pending address change, expiry, simultaneous writes, suppression, paid subscriptions and other entitlement contracts separate.

This comparison covers a single permanent complimentary grant per reader. Gifts, temporary and multiple grants, paid subscriptions, concurrent edits and expiry remain open. No exception approved. Leave [#45](../sessions/phase-9.md) open.

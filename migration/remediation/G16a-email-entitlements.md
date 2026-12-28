# Free member entitlements during email verification

[Phase 8.5 · #223](https://github.com/lukonik/ghostflare/issues/223) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 23 · Requires #10, #31 and #212–222.

**A pending email change leaves the subscriber’s entitlements at the original address.** Confirmation updates the address without changing the member UUID. Ordinary sign-out leaves the browser with no entitlement response body until the original link signs the reader in again. The independent owner has no member entitlement at any step.

[Batch 177](https://github.com/lukonik/ghostflare/blob/22420e9077175484a5f56ce1e261cf8e4d7c5495/migration/sessions/phase-8.5.md#resume) assigned this [comparison](G16a-email-pending-signout.md#free-member-entitlements). The Worker at that revision returned **404** on the first signed-in read in `signed-out-1280`. Ghost returned 200. The new route now matches the following observations.

## What changed for a client

The [browser comparison](../../packages/parity/test/email-pending-signout.test.ts) uses two paths at 1280 × 800 and 390 × 844. Each starts an isolated publication, a staff-only owner and an unnamed free subscriber with Sunday digest alone and Comments on. Automations are off. Both inboxes are local. The reference uses Ghost 6.85.0, SQLite, Source 1.7.7 and the packaged and pinned builds of Portal 2.72.0. The local Worker uses D1.

| GET /members/api/entitlements | Expected on Ghost and observed on the corrected Worker |
| --- | --- |
| Before requesting the new address | 200 for the subscriber at the original address |
| While the verification notice is visible and again after it clears | 200 at the original address on both paths |
| After ordinary sign-out on one path | 204 with zero body bytes. Admin still lists the original address |
| After following the original link in the same browser | 200 at the new address with the original UUID on both paths |
| Independent owner at every step | 204 with zero body bytes |

Neither status carries a Content-Type header. Each client makes **16 signed-in reads and 20 empty reads** across four visits. The [shared verifier](../../packages/parity/member-helpers.ts) checks RS512 against the matching key at `/members/.well-known/jwks.json`, the key ID in the signed payload and the publication’s own issuer and audience. Each signed entitlement has a fresh identifier within its visit, scope `members:entitlements:read`, a 300-second lifetime, `paid: false` and `active_tier_ids: []`. The comparison checks the exact field set without requiring JSON key order or comparing publication-specific identifiers across installations.

The [identity and account checks](../../packages/parity/pending-email.ts) still run separately. Identity uses `members:identity` for 600 seconds. The owner retains staff access, the reader receives 403 from the staff lookup and the same Admin ID follows the new address. Only signup reaches the first inbox. Only verification reaches the second. The same notification and newsletter choices survive on both paths.

## Source and implementation

The pinned [route](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/members/app.js#L79-L84) and [middleware](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/middleware.js#L330-L339) return a raw response for a [current session](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-ssr.js#L354-L365). The [member lookup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/members-api.js#L438-L460) derives the paid flag from status and distinct tier IDs from active subscriptions. The [token service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/services/token-service.js#L40-L64) signs the response. The [key controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/controllers/well-known-controller.js#L34-L40) supplies the public keys. See the upstream [HTTP assertions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-frontend/members.test.js#L117-L134) and [scope checks](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/services/members/members-api/services/token-service.test.js#L50-L103).

The [Worker handler](../../apps/worker/src/members/index.ts) uses the current Better Auth member UUID to read the [profile](../../packages/database/src/members.ts#L380-L423) on each request. The profile already collects distinct current grants. Historical subscriptions can outlast access. The [signer](../../apps/worker/src/members/session.ts) uses the existing publication key and separate scopes and lifetimes. Sending bytes preserves the absent Content-Type. Both status codes are private and carry `no-store`. The [local regression](../../apps/worker/test/member-email.test.ts) checks the identity verifier accepts identity and refuses the read-only response. After ordinary sign-out another read returns an empty 204. No schema, configuration or Portal change is required.

## Reproduce

Run the [reference checks](../../docs/reference.md), [workspace build](../../docs/workspace.md) and [sign-out comparison](../../packages/parity/README.md#sign-out-before-confirming-a-new-email). Keep mail, signed responses and session data private. To reproduce the initial failure, use the Worker built at `22420e9` with this revision’s parity files and run the same test with `-t signed-out-1280`. For adjacent coverage follow [the sign-out groups](G16a-email-signout.md#reproduce), including the [nine return visits](../../packages/parity/README.md#sign-out-after-confirming-a-new-email), and the [four intervening edit comparisons](G16a-email-pending-signout.md#reproduce). Use the [serial Worker checks](G05f-read-more.md#worker-preview-startup) and [database, content and migration checks](G15d-comment-sorting.md#reproduce).

## Verification and review

Each client detected 194 deliberate differences. Of these, 78 belong to [#222](G16a-email-pending-signout.md). Six changed observations per signed read check the address, UUID, scope, lifetime, paid flag and tiers. Each empty read adds one altered body length. Together these add 116. Only the in-memory observations change.

Both Ghost clients passed the four visits before and after the deliberate changes. The corrected Worker passed all four restored visits. The [unsuccessful Ghost confirmation](G16a-email-pending-signout.md#verification-and-limits) did not recur in these runs. Its cause remains unknown. The separate mailbox decoding observation remains open.

Across 25 files the two publications passed 80 shared cases each, matched by file and test name. The five cases skipped on Ghost passed on the Worker. These runs include #10, #31, #105, #108 and #208–222. The pinned Portal build also passed the 16 adjacent name, newsletter, Comments and unsubscribe visits. The observations on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision) still need maintainer decisions.

Reference pin, startup, smoke check and shutdown passed. Frozen workspace, Portal and Comments UI installs and builds passed with warnings about chunk size and upstream tool settings. Typecheck, lint, formatting, 195 database tests, 163 serial Worker tests and 25 content comparisons passed. The Worker count includes all 29 member email tests. The unconfigured preview passed at the default five-second limit in 3.85 seconds. The homepage returned 200 and Admin setup returned 503.

Independent code review confirmed the session lookup, private responses, separate scopes and retained account-switch and address-reassignment checks. The reviewer found no blocker for the free subscriber. An independent reviewer compared all 26 sets of three captures. Addresses, notices, guest actions and saved choices agreed. The earlier [layout differences](G16a-email-pending-signout.md#visual-review) remain. Static images do not establish keyboard order, spoken output or precise timing.

**Desktop capture variation.** In the initial `pending` and `ready` captures at 1280, the pinned Portal card appeared about 30 pixels left of center with a white strip at the right. On the repeat, the packaged client’s `pending-signed-out-1280` and `ready-signed-out-1280` images matched those pinned images byte for byte. Its control remained centered. The cause is unknown. Keep exact positioning separate from the entitlement result.

Independent inventory review confirmed six operations on six pinned paths, three ports and three replacements. Removing the assignment and its evidence in memory reproduced all 1,766 earlier operations and the full prior manifest. Repeated generation retained 10,202 paths, 69 groups and six pending decisions. All 369 migration checks passed. The release index retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,413 operations in total and still uses 139 additional comparison files. This batch extends the file assigned to #222.

## Complimentary tier changes

The free fixture never produces a nonempty list. The [G16a proposal](../audit/follow-ups.md#g16--account-and-subscription-screens) also covers entitlement responses. The [pinned subscription mapping](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/services/member-bread-service.js#L122-L217) represents a permanent complimentary grant as an active subscription. The [existing tier comparison](../../packages/parity/test/tier-access.test.ts#L316-L369) checks profile and article access across grants, switches and revocation. It does not compare the signed entitlement response.

Continue G16a after #10, #31, #32 and #223. Use the existing local tier fixture on Ghost first and then the Worker. Compare fresh entitlement reads in the same sessions for the initially free reader, the matching reader and the reader on another tier. Check the shared-tier interval, removal, switch, revocation and new grant. Verify each publication’s signatures, current email and UUID, scope, lifetime, paid flag and exact tier IDs against the owner’s changes. Check guest and owner isolation, unchanged readers, article and Content API access and the existing free email confirmation paths. Use only permanent complimentary grants. Keep paid subscriptions, gifts, temporary and multiple grants, expiry, concurrency and other G16a checks separate. Leave [#45](../sessions/phase-9.md) open.

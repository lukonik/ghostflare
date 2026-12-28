# Member sign-out across browsers

[Phase 8.5 · #225](https://github.com/lukonik/ghostflare/issues/225) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 12, 15, 17, 19, 20 and 23 · Requires #10, #31, #214, #222, #223 and #224.

[Batch 179](https://github.com/lukonik/ghostflare/blob/a273fc60a62e433275160592117a9b4f54bb8eb7/migration/sessions/phase-8.5.md#resume) assigned the [second-browser comparison](G16a-tier-entitlements.md#sign-out-across-browsers). The [shared test](../../packages/parity/test/member-signout.test.ts) uses four separate publications per site. Each has two independent Chrome contexts signed in as the same free subscriber, another subscriber and a staff-only owner. The first subscriber receives only Sunday digest, the other receives no newsletters and both have comment notifications on. Each sign-in uses its own link from the loopback mailbox.

**The Worker at [a273fc6](https://github.com/lukonik/ghostflare/commit/a273fc60a62e433275160592117a9b4f54bb8eb7) already matched Ghost on all four sign-out choices.** Only all-device sign-out affected the other browser. The changes add a comparison and record its limits. No runtime change.

## What the second browser sees

The owner publishes **Harbor notes** with a public introduction and a members-only paragraph. Both subscribers initially see both paragraphs. The first browser signs out and later signs back in through a new email link. The second browser makes no account changes.

| First browser action | First browser after sign-out | Second browser after sign-out | Second browser after the first signs back in |
| --- | --- | --- | --- |
| DELETE with no body | Preview | Full article | Full article |
| DELETE with `{"all":false}` | Preview | Full article | Full article |
| DELETE with `{"all":true}` | Preview | Preview | Preview |
| Sign out on Account Home | Preview | Full article | Full article |

The direct requests use `DELETE /members/api/session/` and expect an empty 204. On Account Home the comparison clicks **Sign out**, checks the observed JSON request for `all: false` and the 204 status, then checks **Sign in** and **Subscribe** on the homepage. The Worker also sends the displayed member’s UUID. The return link restores full access in the first browser in every case.

The article is the second browser’s first visit after sign-out. An identity or entitlement lookup can clear the ended session on Ghost. Reading the article first checks the next page a reader actually sees. Every visit checks raw HTML, the DOM and the visible article, including the two guest actions. A separate anonymous read warms the same URL and repeats after each stage. On the Worker the comparison uses a second instance for those reads and checks warm hits and private cache bypasses for signed-in readers.

The [member checks](../../packages/parity/member-helpers.ts) run in all four contexts before sign-out, after sign-out and after the first browser returns. A subscriber gets a 200 profile, signed ten-minute identity and signed five-minute read-only entitlement with no paid access or active tiers. Guest reads return 204. The publication’s own public keys verify each signed response. The unrelated subscriber keeps the full article throughout. Only the owner can read the staff profile, and the owner sees only the article preview. The two saved Admin IDs, UUIDs, addresses, newsletter selections and comment preferences stay fixed. The only member mail is three initial sign-in links and one return link.

## Reproduce

Run the [reference checks](../../docs/reference.md), [workspace build](../../docs/workspace.md) and [browser comparison](../../packages/parity/README.md#compare-member-sign-out-across-browsers). Ghost 6.85.0 uses SQLite and Source 1.7.7. Repeat the Portal control with both the packaged and source-built 2.72.0 clients. Use the built Worker with local D1. Run each publication on the same ports in sequence. Keep messages, identifiers, signed responses, credentials, captures and logs private.

Repeat [the pending confirmation paths](../../packages/parity/README.md#sign-out-before-confirming-a-new-email), [tier changes](../../packages/parity/README.md#compare-paid-tiers-and-access), [adjacent groups](G16a-email-signout.md#reproduce) and [intervening edits](G16a-email-pending-signout.md#reproduce). Include `pnpm parity test/email-signout.test.ts test/tier-admin.test.ts test/editorial-permissions.test.ts test/restricted.test.ts --reporter=verbose` for each site. Use the [serial Worker checks](G05f-read-more.md#worker-preview-startup) and [database, content and migration checks](G15d-comment-sorting.md#reproduce).

## Source and target

- Portal’s [sign-out action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L128-L146) calls the [API client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L574-L593) with its default single-session choice. The [Worker control](../../apps/worker/src/members/portal.tsx#L422-L440) retains its account-switch check and returns home.
- Ghost’s [route](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/members/app.js#L81) calls the [middleware](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/middleware.js#L379-L388) and [session service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-ssr.js#L279-L301). All-device sign-out asks the [member API](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/members-api.js#L426-L428) and [repository](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/repositories/member-repository.js#L512-L519) to rotate the transient ID. The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-frontend/members.test.js#L770-L830) check that internal change. The [Worker](../../apps/worker/src/members/index.ts#L492-L515) removes the current Better Auth session or every session for that member in D1.
- Ghost [loads the reader before rendering](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/web/site.js#L138-L142). The Worker [resolves the reader](../../apps/worker/src/posts/public.ts#L440-L453) when serving the article and [bypasses the public cache](../../apps/worker/src/posts/cache.ts#L18-L39) on requests carrying cookies.

## Verification and review

Ghost passed the four visits first. Both sites caught the same **320 deliberate differences**, and all restored visits passed. The additional source-built Portal control caught 84 and passed after restoration. These substitutions change only the observations in memory.

| Visit | Signed and empty entitlement reads | Altered entitlement observations | Other altered observations | Total detected |
| --- | --- | --- | --- | --- |
| Default | 8 signed, 4 empty | 52 | 30 | 82 |
| Single | 8 signed, 4 empty | 52 | 30 | 82 |
| All | 6 signed, 6 empty | 42 | 30 | 72 |
| Portal | 8 signed, 4 empty | 52 | 32 | 84 |

Each signed entitlement supplies six checks for address, UUID, scope, lifetime, paid flag and active tiers. Empty responses supply a length check. Each visit also changes 12 article bodies, 12 observed member UUIDs or absences and six Admin subscription flags. The Portal visit additionally changes the observed DELETE choice and return destination. Independent code review confirmed the four outcomes and counts, the article-first order and the separation of reader and owner access.

The [pending confirmation comparison](G16a-email-entitlements.md) still caught 194 differences per client. Each Portal build on Ghost and the Worker passed four restored visits. The [unsuccessful confirmation](G16a-email-pending-signout.md#verification-and-limits) from #222 did not recur. Its cause and the separate mailbox decoding observation remain open.

Both sites caught all 121 [tier differences](G16a-tier-entitlements.md) and passed the restored tier cases. The [members-only comparison](../../packages/parity/test/restricted.test.ts) also passed on both sites. Switching from a signed-in to a guest view left protected paragraphs out of the warm article, listings and keyed Content API reads.

Across 29 files, both sites passed **87 shared cases** matched by file and test name. The Worker passed six additional cases. The source-built Portal passed the same 21 visits covering ordinary sign-out in this comparison, pending confirmation and intervening edits. These runs cover #10, #31, #32, #105, #108 and #208–225. The observations on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision) still require maintainer decisions.

Reference pin, startup, smoke and shutdown passed. Frozen installs and builds passed for the workspace, Comments UI and Portal. Typecheck, lint, formatting, 195 database tests, 163 serial Worker tests and 25 content comparisons passed. The Worker total includes 29 member email checks. The unconfigured preview passed at the default timeout in isolation and in the suite.

Independent inventory review confirmed four ports and four replacements on eight pinned paths. Removing #225 in memory reproduced the prior manifest, including all 1,777 operations. Repeated generation retained 10,202 paths in 69 groups with six decisions pending. All 372 migration checks passed. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,426 operations and 140 comparison files.

### Visual limits

Independent review covered all 26 pairs in `packages/parity/test-results/member-signout/` at 1280 × 720. The eight additional pinned Portal captures were byte-identical to the corresponding packaged captures. The visible access states agreed. These layout differences remain open.

- In all 18 full-article pairs, including `all-before-first`, the Worker shows the discussion composer and pushes the footer below the viewport. Ghost has no local discussion client in this fixture. Use the [discussion fixture](../../packages/parity/README.md#compare-a-saved-comment-and-its-author-menu) for comments.
- In `all-after-first` both show the teaser, subscriber prompt and guest actions. The header shifts a few pixels. The guest homepage in `portal-guest` has the same actions.
- In `portal-account` both show the account address, Edit, Manage, Sign out and Contact support. The Worker dialog ends about five pixels lower and sits over a sparse [Return to site page](../../apps/worker/src/routes/members.portal.index.tsx#L19-L24). Ghost blurs the Source homepage behind its dialog. Typography and spacing differ.

The captures cover the subscriber’s two desktop contexts. The unrelated reader and owner have automated article and account assertions. Mobile layout, keyboard focus, live updates to an already open page, concurrent sign-out and other browsers remain separate.

## Pending email changes in two browsers

The [single-browser comparison](G16a-email-pending-signout.md) covers ordinary sign-out before confirmation. This comparison covers two browsers at a fixed address. [Ghost’s confirmation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/members-api.js#L321-L334) updates the existing member. The [Worker](../../apps/worker/src/members/index.ts#L404-L445) checks the [pending change](../../packages/database/src/members.ts#L613-L642) before signing the reader in. The current evidence leaves the other browser’s account and article access on the next visit unverified when these actions occur together.

Continue [G16a](../audit/follow-ups.md#g16--account-and-subscription-screens) after #10, #31 and #222–225. In two independent browser contexts sign in the same free subscriber through isolated mail. Request an address change through Portal in the first browser. Compare remaining signed in, ordinary Portal sign-out and all-device sign-out on separate local publications. In the first browser follow the original verification link sent to the new address. Check both browsers on fresh visits before and after sign-out and confirmation, including the warm article, profile, identity, entitlements, address and preferences. Keep the independent owner and other subscriber as controls and verify the two inboxes and saved records. Use only normal client actions. Keep simultaneous requests, extra devices, live updates to open tabs, expiry, suppression, provider accounts and paid access separate. No new exception. Leave [#45](../sessions/phase-9.md) open.

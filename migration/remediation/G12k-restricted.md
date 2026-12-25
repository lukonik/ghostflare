# G12k · Private access when free signup is restricted

25 December 2026 · [#106](https://github.com/lukonik/ghostflare/issues/106) · [Public signup](G12k.md) · [Subscription policy](G15h.md) · [Remaining work](../gaps.md#g12)

**Visitors and members now enter the site code on the page under Paid-members only, Invite-only and Nobody.** Public still lets a visitor subscribe or open the code dialog. Signing in as a member alone never opens the article.

## Scope and source

[Stories 15, 17 and 19](../../docs/specs/ghostflare-migration.md#reading-and-membership) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0010](../../docs/adr/0010-use-better-auth-for-staff-and-members.md) require the reader controls and independent site access. The comparison uses the member flow from #31, private access and staff settings from #46 and #47, the HTTPS reader fixture from #48 and the saved policy from #105.

On Ghost 6.85.0, [allowSelfSignup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/settings-helpers/settings-helpers.js#L23-L33) is true only for `all`. The [private page](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/apps/private-blogging/lib/views/private.hbs#L71-L135) checks that flag and membership. The [controller cases](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/frontend/apps/private-blogging/controller.test.js#L298-L374) cover omission of signup, the inline form and its error. The [middleware](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/apps/private-blogging/lib/middleware.js#L116-L133) returns readers to the requested page on success.

The [Worker](../../apps/worker/src/private-site.ts) now applies the same [policy calculation](../../apps/worker/src/members/signup-access.ts) as the settings APIs when choosing the form for a visit or a rejected code. The existing site grant, confirmation and cache rules are unchanged.

## Expected and observed

The [comparison](../../packages/parity/test/private-restricted.test.ts) passed on Ghost first. For each restriction, the [original Worker](https://github.com/lukonik/ghostflare/commit/da1d5c50212c985897bf129840f7a95fbafefd95) showed guests an email field, a dialog and a link to open it. All three cases failed the assertion that none of these controls should be present. The [server](G15h.md#expected-and-observed) already refused ordinary free signup.

| Saved policy on a private site | Visitor on both sites after the fix | Signed-in free member on both sites |
| --- | --- | --- |
| Public | Email field and a link to the code dialog before and after each restriction | Inline code in the [separate #48 comparison](G12k.md#expected-and-observed) |
| Paid-members only | Inline code | Inline code |
| Invite-only | Inline code | Inline code |
| Nobody | Inline code | Inline code |

For all six restricted visits on each site, the reader reached the same return path with both query parameters. The initial response and the wrong-code response returned 200 with `no-store`. Neither contained the secret code, article title or body. Each showed one inline form and the Owner login link. There was no signup control, code dialog, dialog link or site grant. Only the failed attempt showed “Incorrect access code.” inside the form.

Retrying with the correct code returned both readers to the article and preserved the query and body across reload. Each had one Secure, HttpOnly, SameSite=None site grant at the site root. The member endpoint still returned 204 for the guest and 200 for the signed-in member. A separate browser context still required the code. Restoring Public brought back the guest signup form.

## Reproduce

Use the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md) prerequisites with Docker, Chrome and OpenSSL. Leave ports 2584–2589 free for the new Ghost cases. Run from the root in Bash. The [HTTPS fixture](../../packages/parity/secure-publication.ts) uses separate browser contexts, disposable publications and an isolated mailbox. Keep sign-in links and site codes local.

```sh
unset PARITY_TARGET
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/private-restricted.test.ts --mode changed --reporter=verbose
  PARITY_WORKER=$target PARITY_PRIVATE_SCREENSHOTS=1 pnpm parity test/private-restricted.test.ts --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/private-site.test.ts test/private-preview.test.ts test/private-settings.test.ts test/private-signup.test.ts test/private-reader.test.ts test/subscription-policy.test.ts test/subscription-access.test.ts test/member.test.ts test/member-preferences.test.ts --reporter=verbose
done
node migration/audit/content.mjs
node --test migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/manifest/generate.mjs
node migration/audit/check.mjs --release
```

Each changed run inserted an email input into the disposable browser page. Both sites detected it in all three policies. Fresh sites passed the three restored cases and 12 related checks per target. All 25 content audit observations agreed, including both privacy checks.

## Review and limits

Independent visual review caught a left-aligned message and a moving form after a rejected code. The new position check passed on Ghost. On the intermediate Worker the field moved up 11.55 pixels at both widths and the mobile button moved down by the same amount. The [inline styles](../../apps/worker/src/private-page.css) now follow [Ghost’s field and error rules](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/public/ghost.css#L1134-L1153). The check compares the field and button positions before and after rejection and measures the right edge of the error text for both identities at 1280 × 800 and 390 × 844.

Independent reinspection of the 12 guest pairs in the ignored `packages/parity/test-results/private-reader/` folder confirmed stable controls, focus styling and aligned feedback. Code review added checks that the error is absent initially and appears inside the form. A failed settings assertion now reports only the subscription policy. Review also checked that the [audit](../audit/remediation.mjs) verifies #48 and #106 independently.

The [simplified footer mark](G12k.md#review-and-limits), custom branding and translations remain open. The screenshots cover the default guest page. Member layout was checked in the browser. Separate [Source, Portal and newsletter controls](G15h.md#review-and-limits) and hosted caching remain outside this comparison. No exception was approved.

# G15h · Source and Portal reader controls under subscription access

26 December 2026 · [#108](https://github.com/lukonik/ghostflare/issues/108) · [Subscription policy](G15h.md) · [Restricted private gate](G12k-restricted.md) · [Remaining cases](../gaps.md#g15)

**Source 1.7.7 and Portal now follow the saved subscription policy when no payment provider is configured.** Guests see `Sign in` and `Subscribe` under Public and Paid-members only, a single `Sign in` pill under Invite-only, and no member navigation, Landing hero or footer signup under Nobody. Signed-in members keep `Account` under Public, Paid-members only and Invite-only, lose the `Account` control under Nobody while keeping their session cookie, and regain all controls when Public is restored.

## Scope and source

[Stories 15, 17 and 19](../../docs/specs/ghostflare-migration.md#reading-and-membership) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) and [0010](../../docs/adr/0010-use-better-auth-for-staff-and-members.md) govern reader navigation, signup forms and Portal actions. This builds on #14, #16, #19, #29, #31, #32, #105 and #106.

- Ghost [populates theme site options](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/services/theme-engine/middleware/update-global-template-options.js#L8-L50) and [omits the Portal script when memberships, donations and recommendations are disabled](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/helpers/ghost_head.js#L177-L213). Source 1.7.7 checks `@site.members_enabled` for navigation, Landing header, mid-page CTA, footer signup and sidebar subscribe, and `@site.members_invite_only` for promoting guest `Sign in` to the single navigation button. The Worker [Source renderer](../../apps/worker/src/source/index.ts), [templates](../../apps/worker/src/source/default.liquid), [styles](../../apps/worker/src/source/screen.css) and [client script](../../apps/worker/src/source/source.js) follow the same conditions and preserve in-memory upgrades for the `5e2ea80` R2 Source template set.
- Ghost Portal [evaluates sign-in and available plans](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/helpers.js#L265-L301) across [SignupPage](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/signup-page.jsx#L776-L886), [SigninPage](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/signin-page.jsx#L136-L195) and [AccountHomePage](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/account-home-page.tsx#L13-L53), while [data-attributes.js](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/data-attributes.js#L36-L161) submits Source inline forms and shows server refusal messages. The Worker [directory endpoint](../../apps/worker/src/members/preferences.ts) exposes `members_signup_access` to [MemberPortal](../../apps/worker/src/members/portal.tsx), which gates direct hashes, offered controls, switch links, inline notices and member auto-signout under Nobody.

## Expected and observed

On the [original Worker](https://github.com/lukonik/ghostflare/commit/aa6bf739bf6d14d8d632e6a889ab87475863eb90), both tests in [subscription-readers.test.ts](../../packages/parity/test/subscription-readers.test.ts) passed on Ghost 6.85.0 and failed on the Worker: Source kept `Sign in`, `Subscribe`, the Landing hero and the footer form across all four modes, displayed a generic inline form error under Paid-members only, and opened the editable Portal signup form even when the server refused free signups.

| Saved policy | Guest homepage (1280 × 800 & 390 × 844) | Signed-in member homepage | Guest Portal (`#/portal`, `/signup`, `/signup/free`, `/signin`, `/account`) |
| --- | --- | --- | --- |
| Public (`all`) | `Sign in` + `Subscribe` pill; Landing hero & footer signup shown; inline form returns 201 | `Account` pill; signup areas omitted | `#/portal`, `/signup`, `/signup/free` show signup form; `/signin` & `/account` show sign-in with `Sign up` switch |
| Paid-members only (`paid`, no Stripe) | `Sign in` + `Subscribe` pill; Landing hero & footer signup shown; inline form returns 400 “This site only accepts paid members.” | `Account` pill; signup areas omitted | `#/portal`, `/signin`, `/account` show sign-in without `Sign up` switch; `/signup` shows “This site is invite-only, contact the owner for access.” + `Sign in` switch; `/signup/free` shows “This site only accepts paid members.” + `Sign in` switch |
| Invite-only (`invite`) | Single `Sign in` pill (no `Subscribe`); Landing hero & footer signup shown; inline form returns 400 “This site is invite-only, contact the owner for access.” | `Account` pill; signup areas omitted | Offered `Sign in`, `#/portal`, `/account` and `signin-switch` show sign-in without `Sign up` switch; `/signup` and `/signup/free` show “This site is invite-only, contact the owner for access.” + `Sign in` switch |
| Nobody (`none`) | No `.gh-navigation-members`, no Landing hero, no footer signup; desktop search aligns to right edge | No `.gh-navigation-members` (`Account` omitted); signup areas omitted; session cookie preserved | Direct `#/portal*` hashes on `/` do not open Portal on either target; Worker direct `/members/portal/#/portal/{signup,signup/free,signin}` shows “Memberships unavailable, contact the owner for access.” for guests and `/members/portal/#/portal/account` signs out an authenticated member |

Restoring Public returned warm-cached anonymous HTML, desktop and mobile navigation, inline form signup (`201`, local mail confirmation, new member created), Portal signup (`Returning Reader` confirmed via local mail and verified in Admin) and signed-in member `Account` access on both targets. Under Paid-members only, submitting an unknown address in Portal Sign in sent no mail and created no member. Under both Paid-members only and Invite-only, submitting the existing member in Portal Sign in sent a local sign-in link that authenticated the session and opened Account Home.

## Reproduce

Use the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md) prerequisites with Docker, Chrome and OpenSSL (for the related private-site checks). Leave ports 2590 and 2592 free. Run from the repository root with `PARITY_TARGET` unset.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/subscription-readers.test.ts --mode changed --reporter=verbose
  PARITY_WORKER=$target PARITY_PRIVATE_SCREENSHOTS=1 pnpm parity test/subscription-readers.test.ts --reporter=verbose
done
PARITY_WORKER=1 pnpm parity test/subscription-access.test.ts test/subscription-policy.test.ts test/member.test.ts test/member-portal.test.ts test/member-preferences.test.ts test/private-restricted.test.ts test/private-reader.test.ts test/private-signup.test.ts test/source-settings.test.ts test/source-layouts.test.ts test/source-metadata.test.ts test/source-api.test.ts --reporter=verbose
node migration/audit/content.mjs
node --test migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/manifest/generate.mjs
node migration/audit/check.mjs --release
```

In `--mode changed`, injecting `Subscribe` under Invite-only and forcing the `Sign up` switch visible on restricted Sign in failed both tests on both Ghost 6.85.0 and the Worker. After restoration, both targets passed both tests cleanly.

## Review and limits

Independent code review found three important issues and four minor issues, all resolved and cleared on reinspection:

- Fixed an auto-logout deadlock in [portal.tsx](../../apps/worker/src/members/portal.tsx) when `members_signup_access` transitions to `none` during an in-flight account update, and added an explicit `Sign out` retry button if session deletion fails.
- Added a positive [installedSource unit test](../../apps/worker/test/source-signup-access.test.ts) confirming the `5e2ea80` Source template set upgrades in memory while modified uploads return `null`.
- Tightened [subscription-readers.test.ts](../../packages/parity/test/subscription-readers.test.ts) to cover warm-cache `HIT` priming before policy edits, offered homepage `Sign in` clicks under Public and Paid-members only, direct `/#/portal/signin` under Public, Paid-members only and Nobody (with Invite-only sign-in reached via the offered `Sign in` pill and `signin-switch`), direct `/#/portal/signup` and guest `/#/portal/account` across modes, clicking `signup-switch`, existing member `Account` clicks under Invite-only and after returning to Public, and synchronized Ghost Portal readiness before clicking `data-portal` links.
- Guarded `showBack` with `freeSignupAllowed`, hid backdrop action buttons while loading, neutralized `site === null` error copy on sign-in, and surfaced server `400` refusal messages on stale-tab Portal submissions.

Independent visual review inspected all 24 Ghost vs Worker pairs in the ignored `packages/parity/test-results/subscription-readers/` folder (18 Source desktop/mobile homepage and menu pairs plus 6 desktop Portal pairs). Initial review caught an orphan two-line wrap on the invite-only Portal notice (`max-width: 340px` in `portal.css`) and oversized `17.5px` typography on mobile menu member actions (`screen.css`), plus the unseeded Ghost “Coming soon” post shifting the homepage fold. Removing `max-width: 340px`, scoping mobile `.gh-navigation-members` to `15px`, and calling `singlePostFixture` resolved all three; reinspection confirmed single-line notices, matching `15px` mobile controls, and near-identical homepage alignment at `1280 × 800` and `390 × 844`.

**Remaining differences and limits.** The Worker renders Portal on `/members/portal/` rather than an overlaid homepage iframe, uses a closed Lucide `Mail` icon instead of Ghost’s open envelope with heart, labels sign-in email as `Email address` (`you@example.com` vs `jamie@example.com`), and omits Ghost’s bottom footer border. Paired browser runs exercised only the default homepage (`/`): post, page and archive templates, restricted-post upgrade CTAs ([upgrade.liquid](../../apps/worker/src/source/upgrade.liquid)), mobile Portal dialog layout, clicking controls from the open mobile menu, Landing hero inline form submission alongside the footer form, non-default Source layouts in paired browser runs, Stripe-connected paid signup, disabled Admin Portal customization and newsletter administration/delivery under Nobody, custom themes and other browser surfaces remain outside this comparison. No exception was approved.

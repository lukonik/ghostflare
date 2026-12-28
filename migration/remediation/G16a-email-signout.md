# Signing out after confirming a new address

[Phase 8.5 · #214](https://github.com/lukonik/ghostflare/issues/214) · 28 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 23 · Requires #10, #31, #212 and #213.

**The subscriber can sign out and return by email link with the same account and newsletter choices.** The Worker now sends the same single-session JSON request as Ghost. The Worker still lacks the [code entry option](#return-by-code) shown alongside Ghost’s email link.

[Batch 168](https://github.com/lukonik/ghostflare/blob/7235b0ac4ab077bc0f9e8376ef5791555e72d7ec/migration/sessions/phase-8.5.md#resume) assigned [the comparison](G16a-email-occupied.md#signing-out-after-confirmation). We used Ghost 6.85.0 with SQLite, Source 1.7.7 and Portal 2.72.0 first, then the local Worker with D1. The [shared browser test](../../packages/parity/test/email-signout.test.ts) uses fresh publications at 1280 × 800 and 390 × 844. An independent owner adds **Sunday digest** with automatic enrolment off. The unnamed free subscriber selects only that newsletter, so a reset to signup defaults would be visible.

## The round trip

| Action | Expected from Ghost and observed on the corrected Worker |
| --- | --- |
| Save a fresh address through Edit | The inbox notice appears. Only the original address identifies the member. The new inbox receives the verification link. |
| Confirm the address and reopen Account Home | The member now uses the new address. Admin finds one record at the new address and none at the original one. |
| Choose Sign out | One DELETE to `/members/api/session/` sends `{"all":false}` as `application/json`. Both sites return 204 and navigate to the publication root without a query or fragment. |
| Check Source and revisit `/#/portal/account` | The desktop navigation and the open phone menu show Sign in and Subscribe. The account route shows Sign in with an empty email field. Both member and identity reads return 204. |
| Enter the confirmed address and choose Continue | A sign-in request returns 201. Only the new inbox receives a sign-in link. The reader is still a guest. |
| Follow that link and reopen Account Home and Manage | The signed identity uses the new address. The same subscriber has only Sunday digest selected. The default newsletter stays off. |

The three member messages in order were signup to the original inbox, then update and sign-in to the new inbox. The [mail comparison](../../packages/parity/portal-email.ts) checks every message to either address and every captured member link. It compares recipients and actions without printing links. Staff notifications are separate.

Across these stages the member UUID, Admin ID, free status and newsletter ID stayed unchanged in Admin. While signed in the reader’s profile and [verified identity](../../packages/parity/member-helpers.ts) agreed with that record. The reader always received 403 for staff self lookup. The owner retained the same staff identity and had no member session.

## Request correction and review

[Ghost’s footer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/components/account-footer.tsx#L13-L25) dispatches the [sign-out action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L128-L146). The [upstream control test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/unit/components/pages/AccountHomePage/account-home-page.test.tsx#L28-L33) checks that action. The [client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L574-L593) defaults to a single session and replaces the page on success. [Ghost clears the cookie](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-ssr.js#L291-L300) and [returns 204](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/middleware.js#L379-L393).

At [7235b0a](https://github.com/lukonik/ghostflare/commit/7235b0ac4ab077bc0f9e8376ef5791555e72d7ec) the Worker failed at both widths. The body was absent and the media type was unset. The 204, destination, guest view and return already agreed. The [Portal change](../../apps/worker/src/members/portal.tsx) adds the JSON body and header. The [Worker handler](../../apps/worker/src/members/index.ts) still checks the additional displayed member UUID before deleting the current Better Auth session. On return, [Ghost looks up the existing subscriber](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/members-api.js#L301-L349) and the [Worker](../../apps/worker/src/members/session.ts) matches the member ID and confirmed address before creating a session.

Independent review prompted a second [stale account check](../../packages/parity/test/member-portal.test.ts). After switching readers, both the original bodyless request and the new JSON request returned 409 and left the second reader signed in. The focused Worker case passed and the reviewer confirmed both checks.

## Visual review

Independent review covered all 12 pairs under `packages/parity/test-results/email-signout/`. The final 24 captures matched the reviewed images byte for byte.

- At both widths the `confirmed` and `returned` views retained the account actions and the `choices` views showed the same newsletter selections. The avatar, type, spacing and Comments row shading differ.
- The `guest` views have the same navigation actions. Phone spacing differs slightly. In `signin` the Worker shows a pink focus outline and uses “Email address” where Ghost shows “Email”. The sign-out button has an accessible name of “logout” in Ghost and “Sign out” in the Worker. Keyboard order and spoken output were not compared.
- At 1280 pixels Ghost overlays Source. The Worker’s standalone Portal has a mostly empty background and a Return to site control. Backdrop positions do not represent the same underlying page.
- Both `inbox` pairs show the new address. Ghost offers a link or a six-digit code and Continue. The Worker gives link instructions and Use another email.

## Reproduce

Use the [reference checks](../../docs/reference.md), [workspace build](../../docs/workspace.md) and [sign-out commands](../../packages/parity/README.md#sign-out-after-confirming-a-new-email). For the original failure, build the Worker at 7235b0a in a disposable checkout with this comparison and its `portal-email.ts` helper. Pair only matching states and widths. Run the [occupied address comparison](../../packages/parity/README.md#compare-an-occupied-address-with-an-unused-one) in changed mode to check the shared mail helper.

Build the [pinned discussion client](../../packages/parity/README.md#compare-a-saved-comment-and-its-author-menu) and keep `$client`. For adjacent checks use these groups from the repository root with `CI=true` and `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false`. Use the [database, content and migration checks](G15d-comment-sorting.md#reproduce) and [serial Worker checks](G05f-read-more.md#worker-preview-startup).

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
    pnpm parity test/first-comment.test.ts test/pending-sort.test.ts test/deep-replies.test.ts --reporter=verbose
    pnpm parity test/settings-api.test.ts test/settings.test.ts test/support-address.test.ts --reporter=verbose
    pnpm parity test/member.test.ts test/member-preferences.test.ts test/member-portal.test.ts test/subscription-readers.test.ts test/portal-support.test.ts test/portal-help.test.ts test/empty-plans.test.ts test/tier-access.test.ts test/preview-readers.test.ts --reporter=verbose
    Remove-Item Env:PARITY_COMMENTS_BUNDLE
    pnpm parity test/subscription-access.test.ts test/subscription-policy.test.ts --reporter=verbose
    pnpm parity test/email-change.test.ts --reporter=verbose
    pnpm parity test/email-occupied.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

## Verification

Each site detected 16 deliberate differences across the two widths and passed both restored visits. We also checked the expected failures individually for [#212](G16a-email-change.md) and [#213](G16a-email-occupied.md). Both sites detected all 24 ordinary change differences and all 72 occupied address differences. Changed mode alters the observations in memory. No request signed out all devices.

The first combined Ghost run of the two earlier email files reported ten passes and two failures. During an interruption the occupied address visit from help at 390 pixels exceeded the 90-second timeout. Its disposable Compose project still held port 2984 when the next visit tried to start. We excluded that run, removed only the stranded test project and repeated both files separately with unchanged timeouts and assertions.

All four ordinary changes and eight occupied or unused address cases passed on each site in the separate runs. Across 20 files, 53 shared cases passed on each site. The Worker passed five additional cases skipped on Ghost. We matched the names and counted each passing case once. These comparisons include #10, #31, #105, #108 and #208–214. The observations on #131, #155 and #169 still need maintainer decisions.

The pin, reference startup, smoke check and shutdown passed. Both frozen installs and builds, typecheck, lint, formatting, the unconfigured preview, 195 database tests, 140 Worker tests and 25 content comparisons passed. Warnings concerned large chunks and upstream pnpm and Vite configuration compatibility.

Independent inventory review checked four Portal and four Ghost operations on eight pinned paths, six ports and two replacements. The prior 1,678 operations and the earlier evidence remained intact. Repeated generation kept 10,202 paths in 69 groups, no missing or duplicate entries and six pending decisions. All 358 migration checks passed. The release index still matches 37 historical scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,327 operations and 134 comparison files.

## Return by code

The [G16a proposal](../audit/follow-ups.md#g16--account-and-subscription-screens) includes one-time codes. The [pinned sign-in action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L149-L167) requests this option. [Portal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/magic-link-page.jsx#L260-L316) displays the form when a reference is available. The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/unit/components/pages/magic-link-page.test.jsx#L107) and the two `inbox` pairs establish the missing control. This batch did not submit a code.

After #10, #31, #212, #213 and #214, repeat this scenario with the valid code delivered to the synthetic subscriber’s new local inbox. Keep the email link as a separate control. Compare the sign-in form, return destination, active address, member and Admin identifiers, newsletter choices and independent owner access at both widths. Keep codes, links and session data private. Preserve existing access checks and account switch safeguards.

Keep invalid codes, expiry, simultaneous changes, other browsers, all-device sign-out, collation, intervening profile writes, suppression, provider-linked and paid accounts, delivery failures and wider Portal design separate. No exception approved. Leave [#45](../sessions/phase-9.md) open.

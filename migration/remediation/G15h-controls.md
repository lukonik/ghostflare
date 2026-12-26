# G15h · Signup portal and Newsletter sending

26 December 2026 · [#110](https://github.com/lukonik/ghostflare/issues/110) · [Subscription access](G15h.md) · [Reader controls](G15h-readers.md) · [Immediate delivery](G15h-delivery.md)

**Saving Nobody disables both Admin controls and preserves the Owner’s choices.** Returning to Public restores the previous newsletter switch state. Turning off the switch directly clears the default recipient filter. These actions have different effects.

The warning says that Nobody disables all newsletter sending. [The direct Admin API test](G15h-delivery.md) still submitted the selected edition to existing subscribers on both sites. The warning describes the Admin interface. Do not rely on it to prevent API submissions.

## Expected and observed

The [pinned acceptance case](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/membership/access.acceptance.test.tsx#L212-L234) checks the saved edit, disabled Customize button and newsletter warning. The [original Worker](https://github.com/lukonik/ghostflare/commit/f3c3583423ecc98cb93fdfcb0ba797a78334f7d6) had neither panel. All three new comparisons failed on the missing settings. The following results agree on disposable Ghost 6.85.0 and the updated Worker.

| Owner action on each site | Signup portal | Newsletter sending | Durable result |
| --- | --- | --- | --- |
| Open Settings under Public | Customize available | On, Enabled | Name shown, recipient mode `visibility`, filter `all` |
| Choose Nobody, then Cancel | Available | On | Access stays Public |
| Refuse the policy save with a simulated 403 | Available | On | The form retains Nobody for retry. The server still reports Public |
| Retry, then reload | Customize disabled with a warning | Off, Disabled with a warning | Only `members_signup_access` changed to `none` |
| Follow each warning’s Subscription access action | Both actions reach Membership | Selector fully in view | Nobody remains selected |
| Restore Public and reload | Available | On | Recipient mode preserved |
| Refuse a switch edit with a separate unsaved Nobody draft | Available | On | The refusal leaves the draft intact and Access shows no switch error |
| Cancel the draft, turn the switch off and reload | Available | Off, still operable | Mode `disabled`, filter null |
| Save Nobody, then Public again | Disabled, then available | Remains off, then operable | Mode stays `disabled` |
| Turn the switch on and reload | Available | On | Only the mode changes to `visibility`. The filter stays null |
| Customize, turn off Display name in signup form, save and reload | Name switch unchecked | On | `portal_name` false, Public unchanged |

The [Owner workflow](../../packages/parity/test/subscription-controls.test.ts) ran at 1280 × 800 and 390 × 844. Each confirmed access save sent exactly one key. Both warnings explained the restriction and suggested Invite-only. Only the saved policy affected the panels.

The [API and signup check](../../packages/parity/test/subscription-controls-api.test.ts) separately saved a hidden name field, recipient mode `filter` and a free-member filter. A real Editor’s attempted reversal returned 403. The Owner’s invalid name option `yes` and recipient mode `all` each returned 422. Fresh reads preserved all three settings after each refusal and through Nobody and restored Public. Admin grouped reads separated the Portal and editor fields. The keyed Content settings exposed the name option and recipient mode, excluding the audience filter. A guest opening signup saw the email field throughout Public visits and the name field only when enabled. The guest submitted no signup.

## Source and storage

[Stories 3, 6, 13, 17 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0011](../../docs/adr/0011-port-admin-to-tanstack-start.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) apply.

- [Signup portal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/membership/portal.tsx#L37-L91) and [Newsletter sending](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/email/enable-newsletters.tsx#L24-L101) read the saved policy. [The switch](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/api/settings.ts#L157-L163) treats a saved filter as enabled. The [Worker panels](../../apps/worker/src/admin/subscription-controls.tsx) use [the shared Admin settings query](../../apps/worker/src/admin/publication-settings.tsx).
- The [Portal test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/membership/portal.acceptance.test.tsx#L21-L56) opens customization and saves signup options. The [reader form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/signup-page.jsx#L552-L580) checks the name flag. The [Worker form](../../apps/worker/src/members/portal.tsx) reads it from the [Portal directory](../../apps/worker/src/members/preferences.ts).
- The [Portal name default](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/default-settings/default-settings.json#L437-L444), [recipient defaults](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/default-settings/default-settings.json#L635-L648) and [public settings](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/shared/settings-cache/public.js#L53-L60) map to [migration 0031](../../packages/database/migrations/0031_portal_and_email_settings.sql), [staff writes](../../packages/database/src/staff.ts) and separate [Admin](../../apps/worker/src/auth/settings.ts) and [Content](../../apps/worker/src/posts/public.ts) reads. The [D1 checks](../../packages/database/test/publication.test.ts) cover new and upgraded publications, revision changes, concurrent partial edits, invalid writes and staff role changes. An additional disposable upgrade from 0030 preserved existing private settings, tier choices, comments, analytics and signup policy. Reapplying the raw SQL failed on the duplicate column and left saved preferences intact.

## Reproduce

Follow the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md) prerequisites. Use Docker, Chrome, local fixtures and a clean shell with both parity target variables unset. From the repository root in PowerShell run

```powershell
node reference/checkout.mjs
pnpm install --frozen-lockfile
pnpm build
$checks = @('test/subscription-controls.test.ts', 'test/subscription-controls-api.test.ts')
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity @checks --mode changed
        $env:PARITY_PRIVATE_SCREENSHOTS = '1'
        pnpm parity @checks
        Remove-Item Env:PARITY_PRIVATE_SCREENSHOTS
        pnpm parity test/subscription-access.test.ts test/subscription-policy.test.ts test/subscription-readers.test.ts test/settings-api.test.ts test/settings.test.ts test/default-access.test.ts test/member-portal.test.ts test/newsletter-delivery.test.ts test/admin-interactions.test.ts
    }
} finally {
    Remove-Item Env:PARITY_WORKER, Env:PARITY_PRIVATE_SCREENSHOTS -ErrorAction SilentlyContinue
}
node migration/audit/content.mjs
node --test migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs
node migration/audit/check.mjs --release
```

The first Ghost API and browser runs established the expected settings and controls. Changed mode substitutes an operable newsletter switch after reloading Nobody at each width and an unexpected name field in the guest form. Each target rejected all three changes and passed the restored checks. The changed observations are local to the tests.

The nine adjacent files passed 17 shared tests on each site. Three additional Worker checks covered a lost delivery response, stale Portal controls and a directory with more than 100 newsletters. The [#109 comparison](G15h-delivery.md) still passed. All 25 content audit observations agreed.

Reference smoke and shutdown, frozen install, build, typecheck, lint and formatting passed. Vite warned about large chunks. The workspace passed 183 database tests and 126 Worker tests. All 181 migration tests, inventory, manifest regeneration and release audit passed. The [manifest](../manifest.json) adds nine operations in Admin, Portal and Ghost. Remediation now accounts for 513 operations and 77 additional comparison files beyond the original 359 operations, 37 scenarios and 66 files. The release index still accounts for 95 proposals.

## Review and limits

The first Worker browser run after adding the panels also matched the unrelated comments option named Nobody. The comparison now chooses within the open listbox. Both widths then caught a warning action that left the selector outside the viewport. The action now scrolls to Membership even on a repeated visit. Independent code review found that a refused newsletter save could show its error on the Access form. Separate mutations and the failed-switch comparison cover that case.

Independent visual review compared 12 panel pairs in the ignored `packages/parity/test-results/subscription-controls/` directory. Centering captures kept the mobile navigation bar clear of the warning. Reinspection after adjusting mobile Customize alignment, illustration spacing and desktop warning wrapping found clear labels, warnings, statuses and icons. Minor font and spacing differences remain. Ghost briefly displays Saved on the Access form. The Worker closes its edit controls directly. The Portal dialog displays Saved on both.

These checks cover the settings panels and the signup name option. Full settings navigation, the rest of the designer, newsletter administration, editor choices, scheduled and in-flight sends and hosted behavior were outside this comparison. No exception was approved.

**26 December 2026 follow-up.** See the [editor comparison](G15h-editor.md), [directory checks](G15h-directory.md) and [#114 on changing policy during an immediate send](G15h-in-flight.md). Other settings, scheduled sends and hosted behavior remain [open](../gaps.md#g15).

**27 December 2026 follow-up.** [#115](G15h-scheduled.md) covers scheduled public articles with one selected newsletter under Public and Nobody. Cancellation, restarts and other [G08f cases](../gaps.md#g08) remain open.

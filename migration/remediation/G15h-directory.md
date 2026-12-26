# G15h · Newsletter directory visibility

26 December 2026 · [#112](https://github.com/lukonik/ghostflare/issues/112) · [Subscription controls](G15h-controls.md) · [Editor](G15h-editor.md) · [Direct API delivery](G15h-delivery.md)

**The saved sending preference controls the newsletter directory.** Saving Nobody locks the switch in its off position but leaves the directory and Add newsletter available if sending was previously on. Turning the switch off explicitly removes newsletter controls. The beta layout keeps Automation emails available.

## Expected and observed

The [shared comparison](../../packages/parity/test/newsletter-directory.test.ts) used an Owner, one active newsletter named for the publication, no subscribers and no prior editions. It ran at 1280 × 800 and 390 × 844 on disposable Ghost 6.85.0 and Worker publications. The [original Worker](https://github.com/lukonik/ghostflare/commit/b8a459ddbc2b7d29daad818cdcae0c140d596389) had the saved settings and switch but no directory. All four original comparisons stopped at the missing newsletter row.

The following results agreed on both sites and at both widths. The default layout uses Active and Archived tabs. The Automations beta groups Newsletters and Automation emails together and uses a status dropdown within Newsletters.

| Owner action | Default directory | Automations beta |
| --- | --- | --- |
| Start under Public, mode `visibility` | Active selected, one row and Add newsletter | Newsletters selected, Active filter, same row and action |
| Choose Archived | ArrowRight shows No newsletters found. ArrowLeft restores Active | Escape dismisses the menu without changing Active. Choosing Archived shows the empty result |
| Move to Automation emails and back by keyboard | No such tab | Email design appears without the filter, list or Add. Returning restores Archived |
| Press Enter on Add under Public | Name receives focus and Opt-in existing subscribers starts checked. Cancel restores the directory | Same |
| Save Nobody and reload | Disabled, unchecked sending switch. Active list and Add remain. Open and cancel again | Same, with Newsletters selected |
| Restore Public and reload | Switch enabled and checked. Same directory | Same |
| Switch sending off from Archived and reload | Mode `disabled`. Directory absent | Only Automation emails remains, showing Email design |
| Switch sending on after that reload | Active and Add return immediately | Newsletters returns. Automation emails remains selected until the Owner chooses Newsletters |
| Reload with sending enabled | Active selected | Newsletters selected with Active filter |

The list showed the publication name and No description. Subscribers and Delivered were both zero on desktop and hidden on mobile. Each access save left the stored recipient mode at `visibility`. Each switch edit persisted without changing Public. The Add dialog counted zero existing subscribers. On each site the newsletter readback was unchanged and the browser sent no newsletter writes in these four cases.

### Sources and implementation

[Stories 6, 13 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0011](../../docs/adr/0011-port-admin-to-tanstack-start.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) apply.

- Ghost’s [settings layout](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/layout/settings-sections.tsx#L128-L130) selects [EmailSettings](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/email/email-settings.tsx) or [EmailsGroup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/email/emails.tsx#L89-L105). Both use [the saved preference](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/api/settings.ts#L157-L163). [The acceptance cases](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/email/email-settings.acceptance.test.tsx) distinguish sending off in each layout and check Escape.
- On the disposable beta fixtures only, the test saved Ghost’s `labs.automations` flag through Admin and used the Worker variable `ADMIN_EMAIL_AUTOMATIONS=true` for the [Admin config response](../../apps/worker/src/analytics/index.ts). The [directory](../../apps/worker/src/admin/newsletter-directory.tsx) reads that configuration and the saved [publication settings](../../apps/worker/src/admin/publication-settings.tsx). The switch still applies the [subscription policy](../../apps/worker/src/admin/subscription-controls.tsx) separately.
- [Ghost’s list](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/email/newsletters/newsletters-list.tsx) shows [enabled subscriptions and related posts](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/newsletter.js#L155-L182). For Owner and Administrator requests including both counts, the [Worker Admin API](../../apps/worker/src/auth/audience.ts) reads active and archived lists through [D1](../../packages/database/src/members.ts). The post count joins retained email records to existing posts. The [D1 case](../../packages/database/test/newsletters.test.ts) covers a deleted post, an archived list, disabled email and a member on two lists. The Add dialog counts each enabled member on any active list once. No schema change.
- [Ghost’s Add dialog](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/email/newsletters/add-newsletter-modal.tsx) and [the Worker dialog](../../apps/worker/src/admin/add-newsletter.tsx) return to the corresponding directory on Cancel. Full creation parity remains open.

## Reproduce

Use the [reference prerequisites](../../docs/reference.md) and [workspace commands](../../docs/workspace.md) with local Docker, Chrome and free [fixture ports](../../packages/parity/README.md#compare-portal-and-newsletter-controls). Start from the repository root in PowerShell without parity overrides. Finish the subscription controls suite before starting the content audit because both use port 2594.

```powershell
node reference/checkout.mjs
pnpm install --frozen-lockfile
pnpm build
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-directory.test.ts --mode changed --reporter verbose
        $env:PARITY_PRIVATE_SCREENSHOTS = '1'
        pnpm parity test/newsletter-directory.test.ts --reporter verbose
        Remove-Item Env:PARITY_PRIVATE_SCREENSHOTS
        pnpm parity test/subscription-controls.test.ts test/subscription-controls-api.test.ts test/subscription-policy.test.ts test/settings-api.test.ts test/settings.test.ts test/newsletter-roles.test.ts test/newsletter-preview.test.ts test/newsletter-delivery.test.ts test/member-preferences.test.ts test/content-newsletters.test.ts test/publication-analytics.test.ts test/admin-interactions.test.ts --reporter verbose
    }
} finally {
    Remove-Item Env:PARITY_WORKER, Env:PARITY_PRIVATE_SCREENSHOTS -ErrorAction SilentlyContinue
}
node migration/audit/content.mjs
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
node --test migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs
node migration/audit/check.mjs --release
```

Changed mode reversed the observed visibility of Add newsletter after reloading Nobody. Each target detected the difference four times at that assertion. Each passed all four restored comparisons. After evidence review, both sites also passed expanded checks for filter navigation under Nobody and the immediate switch state and saved preference on re-enabling sending in the beta layout. A fifth Worker-only test exercises recovery. Across 12 adjacent files both sites passed 23 shared cases. Two additional Worker cases passed and were skipped on Ghost. These runs cover [#109](G15h-delivery.md), [#110](G15h-controls.md), [#111](G15h-editor.md), analytics, settings, roles, member preferences and the public directory.

All 25 content observations matched. Reference smoke and shutdown, frozen install, build, typecheck, lint, formatting, 184 database tests, 126 Worker tests, 187 migration checks, inventory, manifest verification and release audit passed. Vite warned about large chunks. The [manifest](../manifest.json) adds ten operations in Admin, its framework and Ghost. Remediation now covers 532 operations and 78 additional files. The original 359 operations, 37 scenarios, 66 files and 95 proposals remain intact.

## Review and limits

Early comparisons isolated two Worker issues with the checks. Each zero needed a separate text element and the subscription option selector also matched the comment setting. The directory now separates values from labels and the test chooses Nobody within the open listbox. The first recovery test used a Promise API newer than the workspace target. It now waits for the request using Playwright.

Independent code review found that losing counts on refresh could interrupt other settings edits. A failed config refresh could also close the Add dialog. The Worker validates the counted response and avoids refreshing the layout on focus or reconnect. Reinspection confirmed the corrections. The Worker-only test supplies an ordinary uncounted response after a successful read. A retry restores the count of one without losing a draft title. This simulates a changed response shape without changing a real role.

Review also found that a late Create response could navigate away from another screen. Only a mounted dialog still at the Add route can redirect. With a synthetic reader, the Worker refused automatic enrollment. After the Owner cleared the option, Back and a new title edit during the delayed request left the new draft intact. The created list appeared and the reader kept only the original subscription. A second opt-out creation from a URL with a query string closed the dialog and returned to the beta panel. These are Worker safeguards, separate from the eight cancellations per site in the paired comparisons.

Independent visual review covered 36 pairs in the ignored `packages/parity/test-results/newsletter-directory/` folder. Compare 16 default and 20 beta pairs, using `add-public` and `add-nobody` for the two policy states. Both show the initial checked option. The controls and text fit at both widths. Some content sits about five pixels lower, and focus outlines, icons, fonts and hover shading differ slightly.

The Worker explains the automatic enrollment limitation before submission. Edit is disabled for newsletters and Email design, and the grip does not reorder lists. Large directories, populated archives, other staff roles, the Labs transition, sender settings, automated messages and successful creation on Ghost remain outside the paired checks. Keep [G15h](../gaps.md#g15) open. No exception was approved.

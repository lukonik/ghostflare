# G15h · Publishing from the editor when signup is disabled

26 December 2026 · [#111](https://github.com/lukonik/ghostflare/issues/111) · [Admin controls](G15h-controls.md) · [Direct Admin requests](G15h-delivery.md) · [Remaining work](../gaps.md#g15)

**Nobody limits what the editor offers.** On Ghost 6.85.0 and the updated Worker, confirming a fresh public post under Nobody creates a web article without an email. An explicit [Admin API request](G15h-delivery.md) can still submit a newsletter under that policy. The editor change leaves this server behavior intact.

## Expected and observed

The [pinned editor test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-publish-journeys.acceptance.test.tsx#L390-L415) expects a disabled Publish on site control, no recipient row and no newsletter parameter under Nobody. The [shared Owner comparison](../../packages/parity/test/newsletter-delivery.test.ts) used one active newsletter, two free subscribers, one unsubscribed member and a loopback provider. Each step opened a new Admin document on a new public draft after reading the saved policy. No Stripe connection was present.

The first Ghost run established the default and the publication request. The [original Worker](https://github.com/lukonik/ghostflare/commit/c9bd2c82ba139038b661d18dba6ad602bbaba6bb) showed Publish on site under Public. The test writer also ran Nobody first and observed a second difference. The publish mode button remained enabled. The two original failures were observed in the test writer’s terminal.

| Saved policy | Ghost and corrected Worker | Confirmed PUT and fresh read on each site | Cumulative local attempts per site |
| --- | --- | --- | --- |
| Public | Publish and email selected, All 2 subscribers | 200, selected newsletter, `email_segment=all`, submitted 2 of 2 | 2 |
| Nobody | Publish on site disabled, no recipients | 200, neither newsletter nor segment parameter, null newsletter and email | 2 |
| Public restored | Publish and email selected, All 2 subscribers | 200, selected newsletter, `email_segment=all`, submitted 2 of 2 | 4 |

On both Public drafts, selecting Publish only disabled the recipient row and displayed Not sent as newsletter. Selecting Publish and email again restored the audience. Free was the only checkbox. Final review named the two subscribers collectively. Nobody offered no radio choices and the confirmation described only web publication. The test confirms from desktop, compares the draft revision and published status, reads back the stored post and checks the unique paragraph through an anonymous HTTP request. The subject matched the title of each edition. Both the HTML and plain text contained its unique paragraph. The receiver accepted one message per subscribed address per Public edition and saw no attempts for the unsubscribed member.

## Recipient edits and recovery

A second publication had a free and a complimentary subscriber. The default included both. Clearing Free without Stripe left no recipients. Both editors warned that only the website would receive the post and allowed web-only review. Back retained the unchecked choice. Rechecking Free selected only the free reader. A first Worker revision silently added the hidden paid segment back and showed two subscribers. The new comparison caught it before confirmation.

After correction, review showed one free subscriber. The request used `status:free` and the receiver recorded one submission to the free reader. Saving that same default filter, switching to Nobody and restoring Public produced the same result on a second draft. The complimentary reader received neither edition. The Ghost [fixture](../../packages/parity/ghost-complimentary-tiers.cjs) enables complimentary tier updates locally without starting a payment.

The Worker also encountered a failed settings read and a failed newsletter read, one at a time. Each blocked review and confirmation. Retrying restored Publish and email. Closing left the original draft revision, null email and zero provider attempts. This check covers the Worker dialog. Ghost [blocks the opener](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-header-actions.tsx#L570-L593) on input failure in source. The [role comparison](../../packages/parity/test/newsletter-roles.test.ts) uses an additional paid tier and the local billing fixture. Each site exposed Paid while withholding the member directory from the Editor.

## Source and decisions

[Stories 6, 11, 13 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0011](../../docs/adr/0011-port-admin-to-tanstack-start.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) apply.

- [Publish inputs](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/use-publish-inputs.ts#L89-L121) and [initial mode](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/publish-options.ts#L244-L342) map to [newsletter settings](../../apps/worker/src/admin/editor/newsletter.ts) and the [publish dialog](../../apps/worker/src/admin/editor/publish.tsx). The Worker resolves the initial mode once. Recounting an edited audience cannot reset the author's mode.
- Ghost [calculates paid membership](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/settings-helpers/settings-helpers.js#L81-L87) from membership and Stripe settings. The [Worker](../../apps/worker/src/auth/settings.ts) reports the flag from signup access and its billing adapter configuration. [Recipient selection](../../apps/worker/src/admin/editor/newsletter-audience.tsx) follows the [unavailable paid segment rule](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/utils/recipient-filter.ts#L166-L185) on edits.
- [Dispatch](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/publish-options.ts#L658-L693) and [confirmation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/components/confirm-step.tsx#L89-L124) correspond to the reviewed selection passed through [writePost](../../apps/worker/src/admin/editor/content.ts). The [manifest](../manifest.json) records nine operations across Admin, its framework and Ghost. The comparison reuses existing files.

## Reproduce

Follow the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md) prerequisites. Use Chrome and Docker with `PARITY_WORKER` and `PARITY_TARGET` initially unset. Leave the [fixture ports](../../packages/parity/README.md#compare-newsletter-delivery) free. Run from the repository root in PowerShell.

```powershell
node reference/checkout.mjs
pnpm install --frozen-lockfile
pnpm build
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-delivery.test.ts -t 'Owner editor|Editing Free' --mode changed
        pnpm parity test/newsletter-delivery.test.ts -t 'Owner editor|Editing Free'
        pnpm parity test/newsletter-delivery.test.ts test/newsletter-roles.test.ts test/newsletter-preview.test.ts test/newsletter-rollback.test.ts test/subscription-controls.test.ts test/subscription-controls-api.test.ts test/subscription-policy.test.ts test/scheduling-admin.test.ts test/admin-editor.test.ts test/publishing.test.ts test/restricted.test.ts --reporter=verbose
    }
} finally {
    Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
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

Both targets rejected two changes to observations in memory. Adding an unsubscribed reader under Nobody failed at `Midday crossings editor provider recipients`. Adding the complimentary reader after editing Free failed at `Edited Free audience`. Both restored comparisons passed. Across 11 files and focused reruns, 18 shared cases passed on each target. Two Worker-only cases covered failed reads and ambiguous delivery outcomes. The direct #109 check passed on both sites.

Reference smoke and shutdown, frozen installation, build, typecheck, lint, formatting, 183 database tests, 126 Worker tests, 184 migration tests, inventory, manifest generation and release audit passed. Vite warned about large chunks. The 25 content observations agreed. Remediation covers 522 additional operations and 77 additional files. The original 37 scenarios, 359 operations, 66 files and 95 audit proposals remain intact.

## Review and limits

Independent review caught the hidden paid selection, saved filter, missing empty audience warning and failed input handling. Reinspection cleared the corrections. The independent visual reviewer compared 20 pairs at 1280 × 800 and 390 × 844 under the ignored `packages/parity/test-results/newsletter-delivery/` directory. Match Morning and Evening options, modes, recipients and review, plus Midday options and review. Using the bundled Inter font and adjusting spacing restored mobile heading wrapping and stacked review buttons. The Worker heading remains slightly narrower. Some controls differ by a few pixels and the desktop Close hover state differed.

Ghost also offers **Email only**. The Worker has no corresponding publication status. Keep that [delivery](../gaps.md#g08) and [API](../gaps.md#g12) work open. Under Public the test switched to Publish only and back, and visited empty-audience review without confirming it. Only Nobody exercised a confirmed web-only publication from the editor. Keyboard navigation, mobile confirmation, zero subscribers, failed counts, staff without count access, complex saved filters, earlier editions, scheduling, in-flight changes and hosted delivery remain outside this comparison. The Worker uses a known nonzero audience count for the default email choice and leaves unsupported saved filters unselected. Ghost uses the publication member count and accepts more filters. No exception was approved.

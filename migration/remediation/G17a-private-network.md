# G17a · Network when a publication becomes private

30 December 2026 · [#326](https://github.com/lukonik/ghostflare/issues/326) · [Audit proposal](../audit/follow-ups.md#g17--additional-publication-features) · [G17](../gaps.md#g17)

The Worker saved the visibility changes. It omitted both Network settings and the Network section in Admin. The [comparison](../../packages/parity/test/network-private.test.ts) keeps the missing fields distinct from false and retains 17 strict differences.

## What the Owner saw

The [reference setting](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/settings/settings-service.js) depends on the [saved choice and visibility](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/settings-helpers/settings-helpers.js). The [Admin section](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/growth/network.tsx) also checks the domain. The development publication ran on loopback. These public values are specific to that fixture.

| After a fresh settings read | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Initially public | Raw choice and calculated field true. Network unchecked and disabled with the custom domain warning. | Both fields and section absent. |
| Private | Raw choice still true, calculated field false. The unchecked disabled switch now shows the private-mode explanation and button instead of the domain warning. | Both fields, switch, warning and button absent. |
| Restored public | Initial state restored, private explanation gone. | Initial omissions unchanged. |

The unfiltered and social_web reads agreed. Each site changed only is_private and password on the private save, then only is_private on the public save. Fresh reads confirmed the disposable code privately and restored the public state. Inspection triggered no social setting change. Six strict differences cover the two projections across the public and private states, five cover the public controls and six cover the private controls.

## Reproduce and review

Use the [workspace](../../docs/workspace.md), disposable Owner, Chrome at 1280 × 800 and ports 28266–28267. Leave PARITY_TARGET unset. For Ghost use the [isolated transport](G04e-local-feature-metadata.md#reproduce), with the staff helper’s normal ports, an internal Docker network, no default route and a loopback forwarder. Keep browser off-origin requests blocked and fulfill the font stylesheet locally. Verify removal. Then build the Worker and set PARITY_WORKER to 1. Run these commands on each target, retaining any masked captures privately with PARITY_NETWORK_SCREENSHOTS set to 1.

~~~sh
pnpm parity test/network-private.test.ts --mode strict
pnpm parity test/network-private.test.ts --mode changed
pnpm parity test/network-private.test.ts --mode changed-api
pnpm parity test/network-private.test.ts
pnpm parity test/private-settings.test.ts test/settings-api.test.ts
~~~

Both targets caught just the altered section and explanation, then the two changed calculated values. Restored diagnostics and both adjacent controls passed. Independent review distinguished browser interception from server isolation. The integrated Ghost comparison also checked the absence of a default route. Visual review covered three Network crops and three masked Worker Access crops. These cover different sections. The Worker crops show visibility only. A separate page-wide check looks for the switch, warnings and button even when the section identifier is missing.

No runtime change or exception. Keep the API and UI differences, service setup, federation, preferences, account states, feed, replies and navigation from the explanation button open.

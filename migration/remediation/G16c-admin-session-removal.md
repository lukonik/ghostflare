# G16c · Sign one member out from Admin

2 January 2027 · [#364](https://github.com/lukonik/ghostflare/issues/364) · Phase 8.5 · Requires #31 and #36 · [Open scope](../gaps.md#g16)

The [later API work](G16c-session-revocation.md) changed the direct Worker result to 204 and ended both selected sessions. The missing Member actions control remains visible in strict mode.

## What the comparison showed

Two isolated browser contexts signed in as the selected member. A third signed in as a different member. The Owner used a fourth. Fresh reads identified each account. Both publications refused guest and member attempts to delete the selected member’s sessions with 403 and retained access. The two contexts for the same reader need not have different Ghost transient IDs.

Ghost’s Owner opened Actions on the selected member and cancelled the sign-out dialog. No DELETE occurred. Both members still read the full protected article. Confirming on a second opening sent exactly one bodyless DELETE to the selected Admin member’s sessions path. The result was 204 with zero or absent Content-Length. Chromium exposes no response stream for that status. Ghost’s service cycles the member’s transient ID.

The [Worker detail screen](../../apps/worker/src/admin/members.tsx) lacked the action, so neither cancel nor confirm was reachable. The strict run stopped there. On a fresh local fixture the Owner called the route directly. The [directory handler](../../apps/worker/src/auth/audience.ts) has no matching sessions branch. The response was an empty 404 and all three readers retained access.

| Fresh check | Ghost after confirmation | Worker after direct request |
| --- | --- | --- |
| Both target browsers | Subscriber gate, profile 204 | Full article, profile 200 |
| Other member | Full article and same account | Full article and same account |
| Owner and both records | Retained | Retained |

The article was read before the profile because a lookup can clear an ended session. A fresh local sign-in restored only the first Ghost reader. No equivalent recovery was needed on the Worker. Paired 1280 × 720 Owner captures showed the missing action. Both reader pairs agreed before and after denial. The later captures compare different operations. The Worker’s additional discussion composer did not determine access. Other staff rights, pending links, stale views and integrations remain open.

## Reproduce

The [comparison](../../packages/parity/test/admin-member-session-removal.test.ts) follows [member-bread-service.js](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/services/member-bread-service.js), [members.test.js](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/members.test.js), [member-actions-menu.tsx](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/members/detail/member-actions-menu.tsx), [member-logout-modal.tsx](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/members/detail/member-logout-modal.tsx). Use the [workspace prerequisites](../../docs/workspace.md) with Chrome, disposable Ghost 6.85.0 and local D1. Leave ports 28284–28285 free for the scenario. Keep mail, provider traffic and browser access local. Use a sealed reference network, synthetic accounts and a private directory for results. Never publish raw output, captures or credentials.

Run from the repository root with `PARITY_TARGET` and `PARITY_WORKER` unset. After the reference sequence, run `pnpm build`, set `PARITY_WORKER=1` and repeat the sequence. Each command starts a fresh fixture. Inspect the expected failures individually.

```sh
pnpm parity test/admin-member-session-removal.test.ts --mode strict
pnpm parity test/admin-member-session-removal.test.ts --mode changed-target
pnpm parity test/admin-member-session-removal.test.ts --mode changed-other
pnpm parity test/admin-member-session-removal.test.ts
pnpm parity test/member-signout.test.ts
```

Changing the first browser’s copied status and separately removing the other member’s copied identity failed the target and unrelated-reader checks respectively. The Worker mutations exercise the direct request path. Strict mode requires the Ghost observations. The restored run separately checks the measured behavior of each site.

## Independent review

Review checked four independent contexts, identities and record reads. Paired detail captures show the missing action. The after-action reader views follow different operations. This comparison changes no production behavior and approves no exception.

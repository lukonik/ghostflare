# Phase 7 · Migration batches

2026-12-20 · **in progress** · 1 of 26 issues verified · [#19–43 remain open](https://github.com/lukonik/ghostflare/issues)

## Batch 1 · Editorial roles

**Verified [#18](https://github.com/lukonik/ghostflare/issues/18#issuecomment-7883017865) on [main at c2e560b](https://github.com/lukonik/ghostflare/commit/c2e560b3d57a4d0ba36427467f01f4ea60a2c79f).** This batch covers the invitation and role changes on the same publication. The staff editor, post ownership checks and same-email member all depended on those fixtures. No other ticket was included.

Preflight matched the [Phase 6 handoff](phase-6.md) at `f418aae`. Issues #1–17 were closed as completed with work on main. The only blocker for #18 was #17. The clean reference matched Ghost 6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. The CLI was signed out. The verified owner connector read the native dependency endpoints and published the reviewed tree against its expected parent. The fetched commit matched the index. GitHub confirmed one evidence comment and closure as completed.

### Results

The [manifest](../manifest.json) records ports of the staff and editorial rules in `ghost` and the affected screens in `clients/admin`. Better Auth and a [D1 batch](../../packages/database/src/staff.ts) replace the credential and invitation transaction. Apply [migration 0006](../../packages/database/migrations/0006_staff_invites.sql) on a disposable local publication. The test runner applies it automatically.

| Check | Expected on Ghost and observed on both publications |
| --- | --- |
| [Invite and accept in Admin](../../packages/parity/test/staff-invites.test.ts) | The owner selected Contributor. POST returned 201 and the isolated mailbox received the signup link. The disabled email matched the invitation. Acceptance returned 200 and the first session 201. Reusing an accepted link returned 404 in the API case. |
| Contributor actions | Chrome created the invitee's draft with 201 and saved a title revision by keyboard. Save and Preview were available. Publish was absent. Attempted publication and edits of the owner's draft returned 403 without changing the saved versions. Direct staff reads of the other draft returned 200. The writer filter returned only the invitee's own work. |
| Role change and member isolation | The owner changed Contributor to Author with 200. The next identity read showed Author on the same staff cookie. The reopened editor enabled Publish. The PUT returned 200 with wildcard invalidation. The article and keyed Content API used the invited writer's slug, distinct from the owner's despite a shared first name. A free member at the same email kept their original member identity and free access and got 403 for the staff draft. |
| [Role and ownership checks](../../packages/parity/test/editorial-permissions.test.ts) | The Contributor could upload an image, change their own draft's visibility and delete it, but could not impersonate another writer. The Author could publish their own post and could not change its visibility. Demotion immediately prevented withdrawal and deletion. Super Editor and Editor could revise another writer's draft. Editor reassigned the primary writer and invited a Contributor but could not invite an Administrator. Administrator could activate Source but could not demote the owner. After logout the staff identity returned 403. |
| Sensitivity | On both targets, replacing a denied status with 200 in a disposable comparison failed at Contributor publication and demoted withdrawal. Normal runs passed again. The stored drafts and publications were never changed by the injected result. |

### Review and limits

Independent review cleared the fixes for incomplete directory pages, accidental replacement of an existing invitation, stale resend, ignored suspension requests and conflicting author slugs. The Worker regression requested one record per page from the real API. An Editor could not overwrite a second-page Administrator invitation. The owner could revoke it. Resending another invitation after revocation stopped on the original ID's 404 and made no POST. The [D1 tests](../../packages/database/test/staff.test.ts) covered upgrade from an existing owner, competing acceptances, stale sender privileges, failed credential insertion, pending, expired, replaced and revoked invitations. A [version guard](../../packages/database/test/posts.test.ts) rejected deletion after reassignment.

Independent visual review compared five 1280 × 720 pairs in ignored `packages/parity/test-results/staff-invites/`. The invite and role dialogs originally opened at the top left. Positioning, the invitation confirmation, signup alignment and Contributor Save were corrected. The final captures waited for the editor body and controls. Both showed Save without Publish for Contributor and Publish for Author. External resources were blocked and Ghost's preloaded font stylesheet was served empty. Its logo failed to load. Worker branding, settings navigation, the shorter role-only profile, editor spacing, focus and controls still differ. Mobile Admin and the full profile workflow remain unchecked.

See [G02](../gaps.md#g02) for the reproduced Author creation error with explicit visibility, the refused integration-role assignment and omitted permission arrays. The Worker refuses a mixed suspension write with 422. Multiple authors and archives remain under #22, wider Admin parity under #30 and token behavior under #40. An open editor may show its existing controls until re-entry. Each API request resolves the current role. Concurrent different signups competing for one slug, hosted D1, configured seat limits and external mail remain unverified. No new exception was approved.

The client had no named role selector. All 14 project definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the corresponding instructions and configured models and efforts for analyzer, auth_migrator, ui_migrator, test_writer, reviewer and visual_reviewer. The orchestrator integrated the permission checks, ran the comparisons and updated GitHub.

### Reproduction

Use [workspace prerequisites](../../docs/workspace.md) and [the role comparison steps](../../packages/parity/README.md#compare-editorial-roles). Tests used Node 26.15.0, pnpm 11.25.0, local Chrome, disposable SQLite Ghost with Source 1.7.7, workerd, D1, R2 and loopback mail. The persistent publication was only smoke tested.

```powershell
pnpm install --frozen-lockfile
node reference/checkout.mjs
node reference/smoke.mjs
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
node migration/manifest/generate.mjs
node --test migration/inventory/generate.test.mjs migration/manifest/generate.test.mjs migration/manifest/graph.test.mjs
pnpm parity --reporter=verbose
$env:PARITY_WORKER = "1"
try {
  pnpm parity draft.test.ts image.test.ts themes.test.ts member.test.ts staff- editorial-permissions.test.ts publishing.test.ts withdrawal.test.ts restricted.test.ts cache.test.ts --reporter=verbose
} finally { Remove-Item Env:PARITY_WORKER }
```

All passed. Ghost ran 13/13 in 201.34 s. Both affected cases passed again in 35.61 s after review. The final Worker ran 12/12 in 53.61 s. Storage uses separate database tests on the Worker. All ten database tests, the build and Worker smoke test passed. Vite still warns about chunk size. Manifest regeneration and 17 inventory and graph tests passed with 10,202 paths, 69 groups, no cycles or missing providers, seven pending classifications and zero fully complete groups. Git diff checks passed.

## Resume

Use [`@prompts/phase-7.md`](../../prompts/phase-7.md). Recheck the live issues first. **#19, publication settings and navigation**, is the earliest eligible issue. After #18 closed, #19–25, #28, #31, #37, #39, #40 and #43 had no unfinished blockers. The new eligible issues are #22 and #40.

| Waiting | Unfinished prerequisites |
| --- | --- |
| #26 | #24 |
| #27 | #21, #22 |
| #29 | #19, #20, #27, #28 |
| #30 | #19–23, #26 |
| #32, #34, #36 | #31 |
| #33 | #32 |
| #35 | #34 |
| #38 | #35, #37 |
| #41 and #42 | #40 |

Append the next batch to this report and preserve the earlier evidence. No deployment or release was performed.

# Phase 2 · Porting rulebook

2026-12-20 · **complete** · [#5](https://github.com/lukonik/ghostflare/issues/5)

[The rulebook, examples and gap inventory](https://github.com/lukonik/ghostflare/commit/26b689b03a90c02be05c71f137686637e3bb2cfb) landed on main. The fetched tree matched the reviewed index. GitHub confirmed [one evidence comment](https://github.com/lukonik/ghostflare/issues/5#issuecomment-7880978021) and closure as completed. Earlier issues #1–4 and both prior handoffs agreed with main.

## Acceptance and review

- An independent read-only reviewer applied the [classification rules](../rulebook.md#classify-the-module) to all three [worked examples](../examples.md). The reviewer classified the publish policy and staff verification decisions as ports. Drizzle on D1 replaces Knex persistence. Better Auth replaces legacy session storage. Keeping the original content helper branches while changing the template interface is an adaptation. LiquidJS and R2 replace Handlebars compilation and disk access.
- The reviewer found two reproducibility issues. The examples now distinguish the temporary checks from the committed replay and seed a contributor-authored draft through an authorized API client. The reviewer rechecked both corrections and found no remaining blockers.
- The [gap inventory](../gaps.md) covers the [Phase 1 questions](../inventory/worker-risks.md#decisions-still-needed-for-the-rulebook) in G01–G13. It records how to handle missing rules, observed differences, approval and rechecks. X01 limits the approved exception to the theme format. Reader behavior still needs verification.

## Reproduction and results

1. `node reference/checkout.mjs` verified Ghost v6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. The checkout stayed clean. The existing publication passed `node reference/smoke.mjs` before and after testing.
2. Two [isolated publish replays](../inventory/publish.md#replay) passed with the [temporary assertions](../examples.md) added in memory. Public reads changed from 404 to 200. ID, HTML and publication time survived restart. A stale edit returned 409 `UPDATE_COLLISION` and preserved the newer title. Restricting the post without a paywall card left both anonymous reads at 200 without the protected paragraph. Source showed the subscription prompt. The second run also confirmed empty API HTML and `access: false`.
3. Both first logins returned 201 with the plain text `Created` and a staff cookie. The staff read returned 200, logout 204 and the next read 403. The second run also checked missing password (401 `UnauthorizedError`, protected read 403). Both disposable projects and volumes were removed.
4. A separate in-container check used the adapter setup from `ghost/test/utils/vitest-setup.ts` and partial registration from `ghost/test/unit/frontend/helpers/content.test.ts`. Loading the serializer before adapter registration failed. After initialization, all four synthetic combinations of guest or free member and paywall marker present or absent passed through `forPost` and `{{content}}`. A protected marker added to an HTML comment in a copy of the guest result triggered the raw-body check. This exercised helper output in isolation.
5. [Workspace checks](../../docs/workspace.md) passed, including the frozen install, build, type-check, lint, formatting and Worker smoke test (1/1). `node --test migration/inventory/generate.test.mjs` passed 5/5. `node migration/inventory/probe-worker.mjs` reproduced scratch I/O success, `EPERM` and `EvalError`. Oxfmt and a local link check passed for the four work files, including 75 local links and 25 fragments.

The client lacked named roles. The 14 role files matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts received the checked-in instructions and explicit Astra model and effort settings for `rulebook_author`, `architect` and `reviewer`. The GitHub CLI lacked an authenticated session. Native blocker checks used GitHub REST and the verified owner connector published against the expected parent.

## Resume

No Phase 2 blockers remain. [#6](https://github.com/lukonik/ghostflare/issues/6) is open and its only native blocker, #5, is completed. Resume with [`@prompts/phase-3.md`](../../prompts/phase-3.md). Carry forward the gap IDs and the two theme gitlinks. G11 (exports) has no assigned issue. No manifest generation or feature work began here.

The upstream suites, device challenges, authenticated member browser checks, distributed caches and Worker feature comparisons remain unrun. The design exercises establish how to test those behaviors.

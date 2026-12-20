# Phase 1 · Upstream analysis

2026-12-20 · **complete** · [#4](https://github.com/lukonik/ghostflare/issues/4)

[Inventory, Worker findings and publish trace](https://github.com/lukonik/ghostflare/commit/ab7148087db7eeafdfe2bea57afb7898283f8a60) landed on main. The fetched tree matched the reviewed index. GitHub confirmed [one evidence comment](https://github.com/lukonik/ghostflare/issues/4#issuecomment-7880851095) and closure as completed. [Phase 0](phase-0.md) and its three completed issues were verified before starting.

## Reproduce and verify

Run from the Ghostflare root. Use the [inventory guide](../inventory/README.md) and [isolated publishing replay](../inventory/publish.md) for setup, the expected results and source locations.

- `node reference/checkout.mjs` verified v6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. The checkout stayed clean. The existing port 2368 publication passed `node reference/smoke.mjs` before and after the trace.
- `node migration/inventory/generate.mjs --details` and independent regeneration yielded `6b4fc2a8518c2db75eb941fe2c1734a6537b0b4edcb66dea24427e476d3984eb`. All 10,202 Git paths matched, with no omissions or duplicates. The [69 groups](../inventory/modules.tsv) include 59 workspace packages. The index counted 2,965 test and support paths, 312 distinct runtime dependency names and two pinned theme gitlinks. The tests under `node --test migration/inventory/generate.test.mjs` passed 5/5, including table agreement and repeat generation.
- `node reference/trace-publish.mjs` used Playwright Core 1.66.1 and Chrome on a new port 2369 publication. Staff setup, session and draft creation returned 201. The anonymous Admin read returned 403. Public slug and Content API reads changed from 404 to 200 after the publish PUT returned 200 with wildcard invalidation. Admin confirmed publication and retained Lexical text without a newsletter email. Source 1.7.7 matched the API title, body and canonical URL. The ID, publication time and HTML survived a Ghost restart. The disposable projects and volumes were removed.
- Early trace attempts exposed an onboarding redirect, a toolbar hidden while typing and different UTC encodings across APIs. The replay waits for onboarding, moves the pointer before clicking Publish, checks both timestamp suffixes and compares instants. An independent clean replay passed. A deliberately changed expected HTML string in a temporary copy failed the restart comparison as intended.
- `node migration/inventory/probe-worker.mjs` ran with workerd 1.20261216.1 and the workspace settings. Scratch I/O worked, creating the reference image directory returned `EPERM`, and constructing a function from a string returned `EvalError`. These are isolated measurements. [Other runtime risks](../inventory/worker-risks.md) remain source findings. Upstream tests were inspected without executing their suites.
- The [workspace checks](../../docs/workspace.md) passed on Node.js 26.15.0 and pnpm 11.25.0, including the frozen install, type-check, build, lint, format check and Worker HTTP test (1/1). Separate Oxlint and Oxfmt checks passed for the new scripts and Oxfmt passed for the reviewed Markdown.

## Review and tooling

The active client did not expose named roles. All 14 role files matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the checked-in instructions and explicit model and effort settings for `inventory`, `analyzer`, `architect`, `test_writer` and the independent read-only `reviewer`. The reviewer found 27 truncated test labels containing escaped quotes. The parser fix, regression test and refreshed digest were verified independently. No review blockers remain.

The GitHub CLI lacked an owner session. Native dependencies were checked through GitHub's REST API. The verified owner connector created the commits and advanced main with an expected-parent check. Local Git fetched and verified the work commit. No account settings changed.

## Resume

No Phase 1 blockers remain. [#5](https://github.com/lukonik/ghostflare/issues/5) is open with #4 as its only prerequisite. Resume with [`@prompts/phase-2.md`](../../prompts/phase-2.md) after preflight.

Carry the [open decisions](../inventory/worker-risks.md#decisions-still-needed-for-the-rulebook) into the rulebook, particularly transactional writes and job recovery, rendering and DOM dependencies, viewer-specific cache invalidation and fixtures beyond SQLite. The inventory's textual matches require review. It does not traverse the two separate theme trees. No rulebook, manifest or porting work began in this phase.

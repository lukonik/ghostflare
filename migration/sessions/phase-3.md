# Phase 3 · Manifest and dependencies

2026-12-20 · **complete** · [#6](https://github.com/lukonik/ghostflare/issues/6)

[Manifest, generator, tests and gap register](https://github.com/lukonik/ghostflare/commit/2655e3e575a8b031a2a19d9addb964b0032587c2) landed on main. The fetched tree matched the reviewed index. GitHub confirmed [one evidence comment](https://github.com/lukonik/ghostflare/issues/6#issuecomment-7881276085) and closure as completed. Earlier handoffs, commits on main and completed issues #1–5 agreed.

## Acceptance and results

Follow the [manifest guide](../manifest/README.md#check-the-baseline) from the repository root. The [manifest](../manifest.json) holds the source map and the saved work for each group.

- `node reference/checkout.mjs` verified Ghost v6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. The clean checkout reproduced the [Phase 1 digest and counts](phase-1.md#reproduce-and-verify). All 10,202 paths reconcile to 69 records, including 59 workspace packages and two theme gitlinks. No missing or duplicate groups. Each record has a proposed classification or an explicit open decision, target or retirement rationale, dependencies, status, review and evidence fields. All start planned. The 46 operations refine mixed groups without recounting paths.
- Independent comparison of the pinned pnpm lockfile against inventory declarations matched all 190 importer links by owner, kind, name, specification and resolved provider. Redirecting a link to a different valid provider in memory failed the comparison. Two excluded templates add six development edges. The full map has 68 runtime and 128 development edges, 1,134 external declarations, zero missing workspace providers and zero cycles. Independent dependency depth agreed on six waves of 18, 28, 12, 5, 4 and 2 groups.
- All 17 inventory and manifest tests passed. Controlled cases reported missing, duplicate and unknown rows, a missing provider, a cycle, a self-loop and downstream blocks. Unaffected groups still sorted. Reordering and rewriting a fixture preserved progress, split decisions, review and evidence by ID. Two `--write` runs on the real file retained SHA-256 `0d9928a63f060fc7702087ab3bce8fbea85191fc4ef462da29fa059dbc814afe`. The default check passed.
- [Workspace checks](../../docs/workspace.md) passed with Node.js 26.15.0 and pnpm 11.25.0, including frozen install, build, type-check, lint, formatting and Worker HTTP smoke (1/1). Separate Oxlint and Oxfmt checks passed for the migration changes. The local [Worker probe](../inventory/README.md#local-worker-measurements) reproduced scratch I/O success, `EPERM` and `EvalError`. `node reference/smoke.mjs` loaded Ghost Admin and confirmed that Source agreed with the Content API.

## Independent review

- A group with an explicitly unassigned operation could appear ready. A regression reproduced it. The generator now withholds the group from candidates and rejects premature completion.
- The initial cache plan missed internal uses. The map now separates public responses from internal stores and records [G14](../gaps.md#g14) for private staff presence and advisory leases.
- A duplicate JSON key could discard prior review text. The generator now rejects it before writing. The reviewer confirmed escaped duplicate keys were also rejected and valid quoted text survived two scratch writes. All findings passed recheck. The reviewer also exercised 4,096 graph cases.

The client lacked named roles. All 14 role files matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the checked-in instructions and explicit model and effort settings for `inventory`, `architect`, `analyzer`, `test_writer` and the read-only `reviewer`. The GitHub CLI was signed out. Native blocker checks used GitHub REST. The verified owner connector published with an expected-parent check.

## Resume

No Phase 3 blockers remain. [#7](https://github.com/lukonik/ghostflare/issues/7) is open. Its only native blocker, #6, is completed. Resume with [`@prompts/phase-4.md`](../../prompts/phase-4.md) after preflight. Use the [issue lookup and eligibility rules](../manifest/README.md#find-eligible-work) for the shared checks. Keep individual comparison evidence in the relevant `work` records.

Seven decisions remain open for HTML import, decoder restrictions, distributed invalidation, job delivery, exports, host upgrades and editor presence. The map flags 17 groups and four individual operations without assigned issues, including the bundled Casper proposal. The package graph covers declared local dependencies. Check HTTP calls, events and packaging separately. The two external theme trees, optional configurations, upstream suites and Worker feature parity remain unverified. No Phase 4 work began here.

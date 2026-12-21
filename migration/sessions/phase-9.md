# Phase 9 · Release readiness

2026-12-21 · **blocked** · [#45 open](https://github.com/lukonik/ghostflare/issues/45#issuecomment-7923599995) · [review commit on main](https://github.com/lukonik/ghostflare/commit/a6024138c50de726a58e4e6e5c36be0935a7e2e1)

**No-go for [`4b3891a`](https://github.com/lukonik/ghostflare/commit/4b3891a301479328a3ad162fa727fb0509965696).** The [release review](../release/README.md) records the exact candidate and [reproduction steps](../release/README.md#reproduce). No application change, new exception, deployment, tag or release was made.

## Blockers

- **G12g, G03d and G05b.** The Worker reported 200 for a privacy update but omitted the enabled flag on reread. Ghost accepted an extended heading draft that the Worker refused with 422. The uploaded Liquid theme repeated page one on a tag, second pages and page 999.
- **G12a–c.** Browser methods and headers differ outside posts. Five keyed reads returned 404 instead of 200. Three listings refused `limit=101`.
- **G01a.** Two runs of the new [paired Admin comparison](../release/large-post.mjs) failed at the same larger edit. Ghost saved and reopened 2,030,090 combined bytes. The Worker returned 422 and preserved the prior 1,995,090-byte draft. Both rejected stale publication with 409.
- **Required work.** All [95 proposals](../release/coverage.md) under G01–G18 remain open. Mail is limited to isolated receivers. Distributed cache invalidation, delivery recovery, billing, additional editor and API behavior, hosted installation and other missing evidence need review. X01 permits the LiquidJS format change alone.

## Evidence

The clean starting tree matched origin/main. All 44 previous issues were completed, their 39 distinct work commits were present on main and in the handoffs, and #44 was the sole native blocker of #45. Independent audits checked all 88 prior criteria and reconciled the proposal list. Ghost 6.85.0 at `a52d8d3` passed checkout and reference smoke checks.

- Independent installation, publishing, the first site's restart and one-way isolation passed on both targets. A clean export without Ghost passed offline dependency installation, build and the Worker rehearsal with Docker unavailable to the test. A copied draft in the other site's listing failed the intended assertion and the restored run passed.
- Ghost ran all 66 files in four groups. There were 72 passes, three failures and six Worker-only skips. A port conflict, a profile field timeout and a missing card list after reload cleared on unchanged individual retries. The Worker ran 65 files with 79 passes and one Image menu timeout. That file passed on retry. All 74 shared cases have passing evidence across attempts. Ghost-only storage and six Worker-only cases also passed. G04d remains open.
- Both targets detected altered restricted and withdrawn content and passed restored comparisons. The 24 audit observations agreed across normal runs around the expected changed-control failure. A passing suite still includes known differences.
- Frozen install, build, typecheck, lint, formatting and 174 isolated unit tests passed. Prior loaded runs timed out in the key and preview tests. Vite warned about large chunks. Inventory, manifest regeneration and verification, 17 tests, the audit index and staged checks passed. All 10,202 paths are accounted for. None of the 69 groups is complete and six decisions are pending.
- The visual reviewer compared 18 fresh pairs. Protected image and paragraph visibility agreed, while Admin, discussion, newsletter, reporting and Portal differences remain. Independent review narrowed the heading claim to the checked node types and tags and clarified the outstanding rollback cases. No blocking finding remained in the report.

All 14 role definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Named selection was unavailable. Two auditors, a visual reviewer and a reviewer used fresh contexts with the prescribed instructions, models and efforts. The GitHub CLI was signed out and a direct push dry run was denied. The verified owner connector checked the dependency and published against the expected parent. The fetched tree matched the five staged files. GitHub confirmed one evidence comment on the still-open issue.

## Resume

Use [`@prompts/phase-9.md`](../../prompts/phase-9.md) for the next candidate. Scope and assign follow-up work explicitly before implementation. Recheck main and #45, address the blockers above and reassess all remaining evidence before changing the verdict. Preserve this decision and its failed attempts in the next review.

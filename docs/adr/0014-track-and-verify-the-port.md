# Account for every upstream module before declaring parity

Passing a set of publishing scenarios can hide features that never made it into the port. Use a machine-readable migration manifest to account for every module in the [fixed baseline](0005-verify-against-a-fixed-ghost-release.md). Record its source, dependencies, target or retirement rationale, classification, status and verification evidence.

## Consequences

Classify work as port, reuse, adapt, replace or retire. Retiring an implementation must account for what happens to its behavior. A replacement such as R2 still needs tests for the behavior formerly provided by local storage.

Use reusable Codex instructions and scripts to coordinate analysis, migration, independent review, parity testing, fixes and auditing. Agents can work in parallel on independent modules. Persist progress in the manifest so work can resume across sessions.

| Stage | Evidence needed to proceed |
| --- | --- |
| Baseline | Reproducible reference checkout and a working Ghost instance |
| Rules and inventory | Migration rulebook, dependency map, gap inventory and manifest reconciled with upstream |
| Verification | Shared scenarios pass on Ghost and detect deliberately introduced differences |
| Publishing pilot | API and Playwright results for the [post lifecycle](0005-verify-against-a-fixed-ghost-release.md) and the [Source theme](0009-render-themes-with-liquidjs.md) |
| Rule refinement | Recurring pilot failures reflected in updated rules and checks |
| Full migration | Dependency-ordered changes with review and verification evidence per module |
| Release review | Every module accounted for, parity results reviewed and intentional differences documented |

## Session and agent assignments

The [project configuration](../../.codex/config.toml) defaults the orchestrator to `gpt-6.3-astra` at `high` with up to three concurrent subagents. Select `xhigh` when starting a session that needs it. Each [named agent](../../.codex/agents/) sets its own model and effort so a demanding planning session can still use a lighter model for inventory work.

| Session | Orchestrator effort |
| --- | --- |
| Repository setup, dependency mapping, test harness, routine migration batches | `high` |
| Architecture analysis, rulebook, pilot, complex migration batches, final audit | `xhigh` |

| Agent names | Model | Effort |
| --- | --- | --- |
| `architect`, `rulebook_author`, `auth_migrator`, `auditor` | `gpt-6.3-astra` | `xhigh` |
| `complex_migrator`, `database_migrator`, `reviewer` | `gpt-6.3-astra` | `high` |
| `migrator`, `ui_migrator`, `test_writer` | `gpt-6.2-sol` | `high` |
| `analyzer`, `fixer` | `gpt-6.2-sol` | `medium` |
| `inventory` | `gpt-6-luna` | `high` |
| `visual_reviewer` | `gpt-6.1-terra` | `high` |

## Escalation and handoff

When a standard migration repeatedly fails the same check, pass the failing case and prior attempts to `complex_migrator`. If unresolved, have `architect` diagnose the cause at `xhigh` and return the correction to the implementer. If multiple agents hit the same issue, inspect the shared rule and add a regression check before repeating the work. Reserve `max` and `ultra` for exceptional unresolved problems on models that support them.

Keep implementation and review independent. Start each session from the manifest, rulebook and last session report. End it by recording completed modules, outstanding failures, verification evidence and the next unblocked work. During the pilot, compare parity results, elapsed time and available usage measurements by role before scaling up.

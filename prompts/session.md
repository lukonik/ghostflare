# Shared migration session procedure

Apply this procedure to the selected phase only. The numbered prompt defines its deliverables and completion test.

## Preflight

1. Inspect the working tree, branch, remotes and current upstream revision. Preserve unrelated changes. Check that the target is [lukonik/ghostflare](https://github.com/lukonik/ghostflare). Fetch the remote state and use a clean, up-to-date base. Never overwrite divergent work.
2. Verify the GitHub identity before writing. For the owner's sessions use `lukonik`. If a connector shows another account, check `gh api user --jq .login` and use the verified CLI for GitHub operations. Other contributors must use their own authorized accounts. If local Git belongs to someone else, use the authenticated author's GitHub no-reply identity for this commit only.
3. Read the [specification](../docs/specs/ghostflare-migration.md), [glossary](../GLOSSARY.md), [architecture decisions](../docs/adr/), especially [ADR 0014](../docs/adr/0014-track-and-verify-the-port.md), and the latest report under `migration/sessions/`. Read the rulebook and manifest when available. Phase 0 creates the first handoff.
4. Check the [phase table](README.md), earlier completion records and live GitHub issues. Read the current ticket bodies, comments and acceptance criteria. Look up native blockers with `gh api --paginate repos/lukonik/ghostflare/issues/NUMBER/dependencies/blocked_by`, replacing NUMBER with the issue number. Check each blocker for completion. A label alone does not establish readiness.
5. For a directly selected phase, stop at any unmet earlier gate and report the filename that resumes it. If the phase already passed, link its evidence and stop. If a ticket was closed as skipped or lacks evidence, reconcile the discrepancy before relying on it. A GitHub access failure is not evidence of an empty backlog.

## Execute

- Work on open, unblocked issues in the selected phase. Apply the live acceptance criteria and the phase's completion test. Use finish steps 1–2 after each independent group, then recheck blockers. Continue through the phase unless its prompt defines a smaller batch. If one path is blocked, continue independent eligible work.
- Delegate independent tasks using the [named roles in ADR 0014](../docs/adr/0014-track-and-verify-the-port.md). Give each agent a bounded task, evidence requirements and distinct write ownership. Use `reviewer` for independent code review, `visual_reviewer` for paired screenshots and `auditor` for the final parity audit. Keep integration, commits and issue updates with the orchestrator.
- If a client lacks named roles, pass the corresponding [agent instructions](../.codex/agents/) and explicit ADR model and effort to a fresh subagent where supported. Report any fallback, missing role or outstanding check. Follow the ADR escalation procedure for repeated failures.
- Reproduce behavior against the pinned baseline. Use the project's actual commands and fixtures. Record expected and observed outcomes for every acceptance criterion. A failing comparison needs a fix, a documented approved exception or an open blocker. Keep secrets, local accounts, real customer data and upstream checkout contents out of public commits and reports.
- Use local or isolated test resources. Sending real mail, charging customers, creating paid resources, production deployments and publishing releases are outside these prompts.

## Finish and resume

1. Inspect the integrated diff, run applicable tests and checks, and update the manifest if present. Stage only reviewed changes for the current work. Commit with issue references, push to the verified repository and check the remote commit. Respect branch protections. If a change awaits merge, leave its issue open.
2. For each verified issue whose changes are on main, record concise evidence and the commit reference on GitHub, close it as completed and verify the result. Avoid duplicate comments or closures on retries. Never claim completion for work that is blocked, unverified or only local.
3. At the end of the session, write or update `migration/sessions/phase-N.md` with the phase number, date, status, issue numbers, work commits, checks and results, review findings, remaining blockers and next eligible work. Use `complete` only when every assigned issue and the phase checks pass, otherwise use `in progress` or `blocked`. Preserve prior batch evidence. Commit and push the handoff. If a write fails, preserve local progress and identify the exact retry step. A resumed session should reconcile published work before editing it again.
4. Report the result, evidence links and remaining issues. Give the exact next prompt filename from the phase table. For an incomplete phase or another Phase 7 batch, return the same filename. End the session here.

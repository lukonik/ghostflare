# Ghostflare session prompts

Open a fresh Codex session in this repository. Use **`xhigh`** by default and **Ultra** for **Phases 5 and 8**. The [project settings](../.codex/config.toml) start GPT-6.3 Astra at `high` in a trusted checkout, so select the recommended effort before sending the prompt. A prompt cannot change the running session's effort.

Send **`@prompts/next.md`** to start or resume the migration. To choose a phase directly, send its filename from the table, for example `@prompts/phase-0.md`.

[Next](next.md) selects the earliest unfinished phase. Each run checks GitHub dependencies, performs the work, verifies it, pushes scoped changes and closes verified issues. It leaves a handoff and stops before the next phase. Phase 7 works one batch at a time. Use the same prompt again for the next batch.

| Prompt | Work | GitHub issues | Suggested effort |
| --- | --- | --- | --- |
| [phase-0.md](phase-0.md) | Foundation and running reference | #1–3 | xhigh |
| [phase-1.md](phase-1.md) | Upstream analysis | #4 | xhigh |
| [phase-2.md](phase-2.md) | Porting rulebook | #5 | xhigh |
| [phase-3.md](phase-3.md) | Manifest and dependencies | #6 | xhigh |
| [phase-4.md](phase-4.md) | Parity harness | #7 | xhigh |
| [phase-5.md](phase-5.md) | Publishing pilot | #8–16 | **Ultra** |
| [phase-6.md](phase-6.md) | Pilot review and rule refinement | #17 | xhigh |
| [phase-7.md](phase-7.md) | Migration batches | #18–43 | xhigh |
| [phase-8.md](phase-8.md) | Inventory and parity audit | #44 | **Ultra** |
| [phase-9.md](phase-9.md) | Release readiness | #45 | xhigh |

Ultra lets subagents tackle independent work in parallel. Prioritize Phase 5, where D1 writes and staff sign-in can be tested separately. In Phase 8, reviewers can check different parts of the migration against the pinned source. If Ultra is unavailable, use `xhigh` for either phase.

This table updates the session recommendations in [ADR 0014](../docs/adr/0014-track-and-verify-the-port.md). The 14 named roles keep their own model and effort settings. Follow the [session procedure](session.md) for delegation, verification, publishing and recovery.

The numbers above describe the original [GitHub backlog](https://github.com/lukonik/ghostflare/issues). Check live issue states and blocking relationships on every run. Additional work found by the audit needs an explicit scope and phase assignment.

# Ghostflare session prompts

Open a fresh Codex session in this repository and send **`@prompts/next.md`**. Use that same message after an interruption or at the beginning of the next session. To choose a phase directly, send its filename from the table, for example `@prompts/phase-0.md`.

[Next](next.md) selects the earliest unfinished phase. Each run checks GitHub dependencies, performs the work, verifies it, pushes scoped changes and closes verified issues. It leaves a handoff and stops before the next phase. Phase 7 works one batch at a time. Use the same prompt again for the next batch.

| Prompt | Work | GitHub issues | Suggested effort |
| --- | --- | --- | --- |
| [phase-0.md](phase-0.md) | Foundation and running reference | #1–3 | high |
| [phase-1.md](phase-1.md) | Upstream analysis | #4 | xhigh |
| [phase-2.md](phase-2.md) | Porting rulebook | #5 | xhigh |
| [phase-3.md](phase-3.md) | Manifest and dependencies | #6 | high |
| [phase-4.md](phase-4.md) | Parity harness | #7 | high |
| [phase-5.md](phase-5.md) | Publishing pilot | #8–16 | xhigh |
| [phase-6.md](phase-6.md) | Pilot review and rule refinement | #17 | xhigh |
| [phase-7.md](phase-7.md) | Migration batches | #18–43 | high or xhigh for complex work |
| [phase-8.md](phase-8.md) | Inventory and parity audit | #44 | xhigh |
| [phase-9.md](phase-9.md) | Release readiness | #45 | xhigh |

The [project settings](../.codex/config.toml) default to GPT-6.3 Astra at `high` in a trusted checkout. Select `xhigh` in the session controls for the phases marked above. The prompt cannot switch the running parent session. See [ADR 0014](../docs/adr/0014-track-and-verify-the-port.md) for the 14 named roles and [the session procedure](session.md) for delegation, verification, publishing and recovery.

The numbers above describe the original [GitHub backlog](https://github.com/lukonik/ghostflare/issues). Check live issue states and blocking relationships on every run. Additional work found by the audit needs an explicit scope and phase assignment.

# Phase 3 — Manifest and dependencies

**Issue** [#6](https://github.com/lukonik/ghostflare/issues/6)

Make the source inventory actionable and resumable. Follow the [session procedure](session.md) using the Phase 1 inventory and Phase 2 rulebook.

1. Generate the dependency map and gap inventory from the pinned upstream source. Report cycles, missing dependencies and the order in which independent units can proceed.
2. Build a machine-readable migration manifest. Reconcile each inventoried module with its classification, target or retirement rationale, dependencies, progress and evidence. Flag missing decisions explicitly.
3. Demonstrate that regeneration preserves recorded review and progress. Test a missing entry and a cycle with controlled fixtures. Explain how to identify the next eligible work.

**Complete when** inventory counts reconcile, missing data is visible, repeated generation preserves progress and the next session can use the manifest without chat history.

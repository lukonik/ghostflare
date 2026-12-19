# Phase 4 — Verification harness

**Issue** [#7](https://github.com/lukonik/ghostflare/issues/7)

Prove that the comparison catches real behavior changes before using it to judge the port. Follow the [session procedure](session.md).

1. Start with upstream tests. Extract portable scenarios for the reference publication's staff, reader and client workflows. Prepare equivalent deterministic fixtures with a configurable target.
2. Run Playwright browser checks and Vitest HTTP checks against the pinned Ghost instance. Record the reference outcome and the handling of environment-specific values.
3. Introduce a controlled difference in a disposable result, show that the comparison fails for the right reason, then restore it and re-run. Keep the upstream checkout unchanged.

**Complete when** the reference run passes and the deliberately altered result has a clear failing comparison. Record both outcomes. The port itself is still unverified.

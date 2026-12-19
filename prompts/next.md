# Start or resume Ghostflare

Execute the next migration session now. Use the [phase table](README.md) and the [session procedure](session.md). Start with the procedure's preflight.

1. Read the state and completion reason of the mapped issues in `lukonik/ghostflare`, including closed issues. Compare them with the latest handoff and available evidence on the repository's main branch. The first run has no handoff.
2. Select the earliest phase with unfinished work, an unresolved check or a missing completion record. An interrupted phase takes priority over later work. If a close or push failed, reconcile that step before repeating implementation. A later unblocked issue does not bypass a phase gate.
3. Open the corresponding numbered prompt and execute it in this session. Announce the chosen phase and first eligible issues. Keep the same preflight results. Run only that prompt, including its finish steps. If a previous batch finished but Phase 7 has work remaining, select Phase 7 again.
4. If every phase is verified, report the latest release verdict and evidence. Leave the repository and tracker unchanged. Do not deploy or publish a release.

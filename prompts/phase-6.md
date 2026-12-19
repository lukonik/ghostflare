# Phase 6 — Pilot review and rule refinement

**Issue** [#17](https://github.com/lukonik/ghostflare/issues/17)

Independently review the integrated pilot and decide whether wider migration can start. Follow the [session procedure](session.md).

1. Run the six [pilot scenarios](../docs/specs/ghostflare-migration.md#publishing-pilot) against the pinned reference and the port, using the same image-bearing content and comparable viewer identities. Check theme activation on the port and compare rendered output against Source.
2. Classify differences. Fix recurring causes in the rulebook, tests and affected pilot code. Re-run the affected comparisons and obtain independent review.
3. Summarize elapsed time, verification results and available usage by role. Identify unmeasured costs and unresolved D1, rendering, authentication or caching risks.

**Complete when** evidence supports proceeding, required comparisons pass and recurring failures have regression coverage. If the pilot is blocked, record why and leave #17 open. Finish before starting wider migration.

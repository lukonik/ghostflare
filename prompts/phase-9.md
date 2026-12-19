# Phase 9 — Release readiness

**Issue** [#45](https://github.com/lukonik/ghostflare/issues/45)

Produce a go or no-go recommendation for the exact candidate revision. Follow the [session procedure](session.md). This prompt ends at a documented decision.

1. Read the Phase 8 audit and check each follow-up against current evidence. Identify the candidate commit and reproduce the self-hosted installation without relying on a running upstream server.
2. Re-run the shared browser, API and publication comparisons against the pinned baseline. Include tests for work added after the initial inventory. Verify the pilot's access and cache checks and the complete issue acceptance record.
3. Report the candidate, checks, approved deviations, regressions, missing evidence and unresolved required work. Give a reproducible verdict. Any unresolved regression or required work means no-go.

**Complete when** the verdict and supporting evidence are recorded. Only mark readiness when the checks support it. For a no-go, leave #45 open with exact blockers and return this filename for the recheck. For a go, end with the report link. Do not tag, deploy or publish a release.

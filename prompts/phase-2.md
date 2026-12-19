# Phase 2 — Porting rulebook

**Issue** [#5](https://github.com/lukonik/ghostflare/issues/5)

Turn the Phase 1 evidence and approved architecture into instructions a migration agent can apply consistently. Follow the [session procedure](session.md).

1. Define how to preserve upstream business rules, select a replacement, handle unsupported runtime behavior and classify a module. Tie decisions to the relevant ADRs.
2. Work through a post operation, a staff authentication flow and a theme helper on paper. For each, identify the upstream contract, target behavior, verification method and potential differences.
3. Have an independent reviewer apply the rules to the examples. Resolve ambiguities covered by existing decisions and record open questions, exceptions and the process for changing a rule.

**Complete when** the examples can be classified and tested from the written rules and every unresolved case has a place in the gap inventory. Keep this phase free of feature implementation.

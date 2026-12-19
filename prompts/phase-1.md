# Phase 1 — Upstream analysis

**Issue** [#4](https://github.com/lukonik/ghostflare/issues/4)

Inventory the pinned Ghost implementation. Follow the [session procedure](session.md) and use the working reference from Phase 0.

1. Produce a repeatable inventory of upstream modules, tests, runtime dependencies and observable behavior. State what the inventory counts and how it handles generated code and workspace packages.
2. Trace one publish action from the Admin interaction through authentication, API, persistence and rendering to the reader. Capture the HTTP and browser results, relevant upstream tests and gaps.
3. Identify Worker incompatibilities and their affected modules. Distinguish observed failures from risks awaiting a test. Re-run the inventory to check reproducibility.

**Complete when** another contributor can regenerate the inventory and reproduce the publishing trace from the evidence. Finish with the unresolved decisions for the rulebook.

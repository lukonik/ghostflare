# Phase 8 — Inventory and parity audit

**Issue** [#44](https://github.com/lukonik/ghostflare/issues/44)

Reconcile the complete migration with the pinned source. Follow the [session procedure](session.md) and separate audit work from implementation.

1. Rebuild the inventory and compare it with the manifest and merged changes. Account for every source module, including replaced or retired implementations.
2. Check that each preserved behavior has evidence. Review client contracts, browser workflows, identity boundaries, billing and newsletter fixtures, theme differences and the isolated installation rehearsal.
3. Distinguish regressions, inherited failures, environment failures, missing coverage and approved exceptions. For each gap, propose a bounded follow-up with dependencies, reproduction steps and acceptance criteria.

**Complete when** every module is reconciled and the audit report explains each outstanding difference. Completing #44 documents findings. Carry all unresolved findings into the release review even if the issue closes.

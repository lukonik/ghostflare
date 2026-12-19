# Phase 0 — Foundation

**Issues** [#1](https://github.com/lukonik/ghostflare/issues/1) · [#2](https://github.com/lukonik/ghostflare/issues/2) · [#3](https://github.com/lukonik/ghostflare/issues/3)

Establish a reproducible workspace and a separate running Ghost reference. Read and follow the [session procedure](session.md) from preflight through handoff. The repository already includes the project configuration and custom agent definitions.

1. When both are open, delegate #1 to `migrator` and #2 to `complex_migrator` in parallel. Give the workspace and reference tasks distinct file ownership. Use `reviewer` for independent review.
2. For #1, create the pnpm workspace, strict TypeScript configuration, Vite, Oxlint, Oxfmt, Vitest and a minimal TanStack Start Worker. From a clean installation, build, type-check, lint, check formatting and serve a smoke-test page.
3. For #2, verify the release tag and exact commit in [ADR 0005](../docs/adr/0005-verify-against-a-fixed-ghost-release.md) before checking out Ghost. Keep the upstream tree outside package discovery and commits. Document a repeatable start, seed and stop procedure. Open Admin and retrieve the same reference post through the site and Content API. If the pin differs, report both revisions and leave #2 open.
4. Once both issues pass, complete #3. Verify the loaded agent roles and effort settings against ADR 0014. Preserve filename routing when extending the root guidance. Establish progress tracking and a first handoff. Have an independent fresh context reproduce both smoke checks using only repository instructions. Record the outcome.

**Complete when** both environments can be reproduced independently and the handoff identifies #4. Finish the session before porting any feature.

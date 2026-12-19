# Keep the Ghost reference checkout separate from the pnpm workspace

Organize the port as a pnpm monorepo with application and package boundaries informed by the upstream dependency graph. Keep a reproducible checkout of the [Ghost baseline](0005-verify-against-a-fixed-ghost-release.md) at `upstream/ghost`, outside the workspace's package discovery. This lets contributors run both implementations side by side while keeping their dependencies and build tools independent.

Use strict TypeScript, Vite, Oxlint and Oxfmt for the port. Keep the reference checkout on its original toolchain so changes to our tooling cannot alter the baseline.

# Port Ghost Admin to TanStack Start and UI SDK

Preserve Ghost Admin's appearance and interactions while migrating its implementation to React and TanStack Start. Use shadcn/ui components built on UI SDK primitives, styled with Tailwind CSS and Lucide icons. Reuse compatible Ghost components where they preserve the existing experience.

## Consequences

Use TanStack Router, Query, Form and Table for navigation, server state, forms and tables, with Zod for validation. The [shadcn CLI](https://github.com/shadcn-ui/ui/blob/main/skills/shadcn/cli.md) supports the `ui-sdk` base. [UI SDK for React](https://ui-sdk.dev/docs/react/installation) is in beta, so verify interaction changes against Ghost using Playwright when upgrading.

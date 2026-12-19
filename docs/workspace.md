# Ghostflare workspace

Use Node.js 24 or 26 and pnpm 11.25.0. Install the pinned pnpm version with `npm install -g pnpm@11.25.0` if needed. Run the commands below from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
```

`pnpm build` creates the Worker and its static assets in `apps/worker/dist`. `pnpm test` builds the Worker, starts a local preview on an available port, verifies that `/` returns the rendered HTML, and shuts down the preview.

Run `pnpm dev` and open `http://127.0.0.1:3000/`. The page should display **Ghostflare Worker is running**. To serve the production build locally, run `pnpm build` followed by `pnpm preview` and open `http://127.0.0.1:4173/`. Press Ctrl+C to stop either server.

The port's workspace discovers packages under `apps/` and `packages/`. The Ghost checkout under `upstream/ghost` uses its own toolchain. Building, checking, and serving the Worker requires no Ghost checkout, database, or Cloudflare account.

Vite regenerates `apps/worker/src/routeTree.gen.ts` when starting development or building. Commit route-tree changes when adding or changing file routes so a fresh checkout can type-check immediately. See the [TanStack Router FAQ](https://tanstack.com/router/latest/docs/faq#should-i-commit-my-routetreegents-file-into-git).

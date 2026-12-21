# Ghostflare

Ghostflare is an independent effort to port [Ghost](https://github.com/TryGhost/Ghost) to Cloudflare Workers. The goal is to let a publisher run one publication in their own Cloudflare account while keeping Ghost's editorial workflows and API contracts.

You can set up a publication, write in Admin and publish to the bundled Source theme on a local Worker. Ghost is only needed for reference comparisons. The [migration reports](migration/sessions/) describe the tested workflows and remaining differences.

## Run locally

- [Start an isolated publication](docs/workspace.md#start-an-isolated-publication) with local D1 and R2. The walkthrough also covers running two independent publications from one build.
- [Worker setup and checks](docs/workspace.md) use Node.js and pnpm. Run `pnpm install --frozen-lockfile` and `pnpm test` to build and check the rendered page.
- [Ghost reference](docs/reference.md) uses Git, Node.js and Docker. Verify the pinned release before starting the publication. The guide covers the bundled Source theme, seed post, HTTP checks and shutdown.
- [Upstream inventory](migration/inventory/README.md) covers the pinned packages, tests and Worker risks. [Replay a publish action](migration/inventory/publish.md) in an isolated Ghost publication.
- [Migration manifest](migration/manifest.json) records dependencies, proposed decisions and progress. [Check the map and find the next work](migration/manifest/README.md) before editing a record.
- [Parity harness](packages/parity/README.md) runs a shared Playwright and Vitest publishing scenario against disposable Ghost. Reproduce a controlled API mismatch with `pnpm parity --mode changed`.
- [Session reports](migration/sessions/) record progress, evidence and the next task. Start with the [Phase 0 handoff](migration/sessions/phase-0.md) to reproduce both environments.

## Start here

Start or resume the migration in a fresh Codex session. Select **`xhigh`** by default or **Ultra** for Phase 5 (publishing pilot) and Phase 8 (inventory and parity audit). Then send `@prompts/next.md`. See the [phase table](prompts/README.md) for individual prompts and effort settings.

- [Migration specification](docs/specs/ghostflare-migration.md) covers the user stories, acceptance criteria and delivery sequence.
- [Architecture decisions](docs/adr/) explain the choices behind the port.
- [Porting rulebook](migration/rulebook.md) explains how to classify changes, [apply the rules](migration/examples.md) and [record gaps and exceptions](migration/gaps.md).
- [Glossary](GLOSSARY.md) defines publication and migration terms.
- [GitHub issues](https://github.com/lukonik/ghostflare/issues) track work and dependencies.

## Publishing pilot

The [publishing pilot](migration/sessions/phase-5.md) compared drafting, media uploads, publishing, members-only access and unpublishing against the [Ghost v6.85.0 baseline](docs/adr/0005-verify-against-a-fixed-ghost-release.md) through the browser and HTTP APIs.

The Worker combines Admin, the APIs and public rendering. It uses D1 for relational data and R2 for media and uploaded themes. The default theme is a LiquidJS port of Source. Existing Handlebars themes require porting, and importing an existing publication is outside the initial scope.

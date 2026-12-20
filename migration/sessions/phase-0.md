# Phase 0 · Foundation

2026-12-19 to 2026-12-20 · **complete** · [#1](https://github.com/lukonik/ghostflare/issues/1), [#2](https://github.com/lukonik/ghostflare/issues/2), [#3](https://github.com/lukonik/ghostflare/issues/3)

## Reproduce from a clean checkout

Run from the Ghostflare repository root. The two checks can run independently.

1. Follow [Worker setup](../../docs/workspace.md) with Node.js 26 and pnpm 11.25.0. Use the frozen install, build, type-check, lint, format check and test commands. Expect one passing HTTP test and **Ghostflare Worker is running** at the development URL. Stop the development server after checking.
2. Follow [Ghost setup](../../docs/reference.md) with Git, Node.js and Docker Compose. Verify the tag before starting Ghost. For a clean seed use a new Compose project name as described in the guide. Open Admin without submitting the setup form. Confirm the public **Coming soon** article and run the smoke script. Expect the Source and Content API agreement message. Stop the same Compose project when done.

## Evidence

- [Worker and reference](https://github.com/lukonik/ghostflare/commit/911afc163338138295fd2baf0587c349583e701c) and [session guidance and reproduction](https://github.com/lukonik/ghostflare/commit/84f7a53f52b27d2cd92a2d44bcf27efd3e0c98cc) landed on main. GitHub confirmed all three issues closed as completed. Independent review found no blockers.
- #1 passed from a clean export without Ghost on Node.js 26.15.0 and pnpm 11.25.0. The frozen install, strict type-check before build, Vite build, Oxlint and Oxfmt passed. Vitest passed 1/1 against the built Worker. The development server returned HTTP 200 with the expected heading.
- #2 matched GitHub tag `v6.85.0` and detached HEAD to `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. A deliberately mismatched tag reported both revisions and stopped before cloning. A new volume seeded Ghost 6.85.0 with Source 1.7.7. Chrome displayed Admin setup and the article. Admin, article and Content API returned HTTP 200. URL, title and full article body agreed. The HTTP check also passed after restart.
- #3 matched the project defaults and all 14 role assignments to [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Codex CLI 0.178.0 rendered the expected models and efforts in `codex debug prompt-input` with a temporary copy of the project configuration and roles as `CODEX_HOME`. The active client lacked named roles. Fresh contexts received the checked-in instructions and explicit model and effort selections. `migrator` and `complex_migrator` implemented separate issues. A separate read-only `reviewer` checked both, confirmed review independence, verified the role table and found no routing or documentation blockers.
- A fresh `test_writer` context followed this handoff from a clean clone of `911afc1` with the draft documentation added. All six workspace commands passed. Chrome confirmed the Worker heading, Admin setup and the seed article. A separate Compose project with a new volume passed the Ghost smoke script. Both test servers stopped. The tester identified #4 without chat history.
- The development page has no favicon. A request for `/favicon.ico` returned 404 and reproduced a TanStack Router fallback warning. The page at `/` returned 200 and rendered correctly.

## Resume

No Phase 0 blockers remain. GitHub listed #3 as the only blocker of [#4](https://github.com/lukonik/ghostflare/issues/4) and confirmed it completed. Start upstream inventory with [`@prompts/phase-1.md`](../../prompts/phase-1.md) after the usual preflight.

The shallow checkout leaves the Casper and Source submodules uninitialized. Account for those pinned paths during inventory. The running image includes Source.

# Phase 4 · Verification harness

2026-12-20 · **complete** · [#7](https://github.com/lukonik/ghostflare/issues/7)

The [shared checks and manifest evidence](https://github.com/lukonik/ghostflare/commit/be246434a5339df31c4e68c0e34f52eaac08c399) landed on main. The fetched tree matched the reviewed index. GitHub confirmed [one evidence comment](https://github.com/lukonik/ghostflare/issues/7#issuecomment-7881507319) and closure as completed. Issues #1–6, prior handoffs and the commits on main agreed.

## Reference results

Follow the [reproduction guide](../../packages/parity/README.md) for setup, the pinned upstream tests and how to supply a target. `node reference/checkout.mjs` verified Ghost v6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. The separate checkout stayed clean. The reference image ran SQLite, legacy authentication and Source 1.7.7 with no subscribers and an unused SMTP endpoint.

| Check             | Expected and observed                                                                                                                                                                                                                                                                                                 |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Staff and draft   | Playwright in Chrome opened Admin (200), set up the owner and started a session (both 201). The draft POST returned 201. A staff GET returned 200 with the saved title, slug and complete Lexical paragraph before anonymous checks began.                                                                            |
| Denials           | Anonymous Admin GET returned 403 `NoPermissionError`. The keyed Content API slug read returned 404 `NotFoundError` and the permalink returned 404. All three bodies omitted the title and paragraph.                                                                                                                  |
| Publication       | The immediate publish PUT included the revision and returned 200 with the original ID and `X-Cache-Invalidate: /*`. The Posts dialog confirmed success for **Harbor notes**. The staff read returned the published status, same paragraph and null email.                                                             |
| Reader and client | The anonymous browser and Content API both returned 200. The raw page and API contained the expected paragraph HTML. The visible heading, body, canonical URL and public URL matched the fixture. The full API post omitted editor formats. With `fields=title,url` the result contained exactly slug, title and URL. |

Each fresh publication supplied its own credentials, ID, origin and timestamps. The [scenario](../../packages/parity/test/publishing.test.ts) checked the same ID within a run, the exact permalink for that origin, and equal publication instants with `Z` on Admin and `+00:00` on Content. The staff and reader used separate 1280 × 800 browser contexts.

## Controlled difference

1. `pnpm parity` passed 1/1 on a new project using port 2370.
2. `pnpm parity --mode changed` exited 1 with one failure. Only the copied response URL changed. The failure named `GET /ghost/api/content/posts/slug/harbor-notes/?fields=title,url` and showed expected `/harbor-notes/` and received `/404/` on the same origin. This reproduces the symptom covered by the narrowed-field test in `ghost/test/e2e-api/content/posts.test.js`.
3. `pnpm parity` passed 1/1 after removing the flag. All three temporary projects and volumes were removed.
4. The same test passed with `PARITY_TARGET` set to a separately started fresh Ghost on port 2371. It remained healthy and served the article with HTTP 200 until separate cleanup. Eight invalid target cases were rejected, including port 2368. The original publication passed `node reference/smoke.mjs` before and after the checks.

## Review and checks

The initial assertion expected a plain `text` node. The live staff read and Koenig's `koenig/koenig-lexical/test/e2e/paste-behaviour.test.ts` showed `extended-text`. The harness now checks that node type before and after publication. Independent review found that a failed publication dialog containing “published” could pass. The browser now requires the success copy from `clients/admin/src/posts/list/post-celebration-copy.ts` and the fixture title. The reviewer checked the failure examples and cleared the change. Both origins and the controlled failure passed recheck.

The [workspace checks](../../docs/workspace.md) passed on Node.js 26.15.0 and pnpm 11.25.0, including frozen install, build, strict type-check, lint, formatting and the Worker HTTP smoke test (1/1). All 17 inventory and manifest tests passed. The [manifest](../manifest.json) still reconciles 10,202 paths in 69 groups. All six #7 records distinguish the reference evidence from outstanding checks. The Worker probe reproduced scratch I/O success, `EPERM` and `EvalError`.

The active client lacked named roles. The 14 role files matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the checked-in instructions and explicit model and effort assignments for `analyzer`, `test_writer` and the independent read-only `reviewer`. The reviewer inspected the code and run evidence. The orchestrator ran the live tests. The GitHub CLI was signed out. GitHub REST supplied native blockers and the verified owner connector published with an expected-parent check.

## Resume

No Phase 4 blockers remain. Resume with [`@prompts/phase-5.md`](../../prompts/phase-5.md) after preflight. [#8](https://github.com/lukonik/ghostflare/issues/8) (D1 post storage) and [#9](https://github.com/lukonik/ghostflare/issues/9) (staff sign-in) are open. Their only native blocker, #7, is completed. Issues #10–16 still have open dependencies.

The harness establishes one Ghost reference scenario. Worker publishing, paired visual comparisons, member access, warmed caches, newsletter options, upstream fixture builders and the concurrency helper remain unverified. Upstream tests were inspected without running their suites. No pilot changes, deployments or releases were made.

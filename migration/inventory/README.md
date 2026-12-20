# Ghost v6.85.0 inventory

[Issue #4](https://github.com/lukonik/ghostflare/issues/4) covers [the module counts](modules.tsv), [a publish action](publish.md) and [risks by operation](worker-risks.md). The inventory describes [Ghost at a52d8d3](https://github.com/TryGhost/Ghost/tree/a52d8d396e3f39618fc704244f0bf5e925f25dd5). It makes no migration decisions.

## Regenerate

From the Ghostflare root, use Git and Node.js 24 or 26. The [checkout step](../../docs/reference.md) checks the remote tag. The generator then checks both the local tag and HEAD, reads the pinned Git tree and batches blob reads directly from Git. It needs no Ghost install. This avoids checkout line endings, untracked files, timestamps and local path differences.

```sh
node reference/checkout.mjs
node migration/inventory/generate.mjs --details
node --test migration/inventory/generate.test.mjs
```

The generator prints the counts below. Without flags it writes nothing. `--details` replaces the ignored `reference/.local/inventory.json`. The test generates two inventories, compares their digests and checks the committed table. To regenerate just the table, run `node migration/inventory/generate.mjs --table` and inspect `git diff -- migration/inventory/modules.tsv`. Keep the detailed index local because it includes upstream labels.

The SHA-256 of the complete result, serialized with `JSON.stringify` without indentation or a trailing newline, was `6b4fc2a8518c2db75eb941fe2c1734a6537b0b4edcb66dea24427e476d3984eb` on repeat runs. The pretty-printed file has different bytes.

## What the counts mean

| Measure              |                                           Count | Inclusion rule                                                                                                                                                                             |
| -------------------- | ----------------------------------------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tracked paths        |                                          10,202 | One record per path, including symlinks, assets, tooling and gitlinks. All 10,202 belong to a group. Zero missing or duplicate paths.                                                      |
| Module groups        |                                              69 | Nearest enclosing `package.json` by directory, with the root owning remaining paths. Nested manifests own their own files. Every individual path remains addressable.                      |
| Workspace packages   |                                              59 | Positive and negative package globs in the pinned `pnpm-workspace.yaml`. The other ten groups are the root, an i18n script, two templates and six theme fixtures.                          |
| JS and TS paths      |                                           8,166 | Includes JSX, TSX, CommonJS and ESM variants, declarations, tests and generated files.                                                                                                     |
| Test paths           |                                           2,965 | 2,655 files named `*.test.*` or `*.spec.*`, plus 310 JS/TS paths under test, spec or e2e directories, including helpers.                                                                   |
| Fixture paths        |                                             459 | Fixture and snapshot directories and `.snap` files. Explicit test names take priority. Schema fixtures initialize real publications. The test-data workspace includes executable builders. |
| Generated candidates |                                              17 | Distribution, generated or built asset paths and generated, gen or min suffixes. Includes 14 theme fixture assets. Other compiled outputs may lack these names.                            |
| Runtime declarations |                                             488 | Across all manifests, 476 dependencies, 2 optional and 10 peer declarations use 312 distinct names. The 842 development declarations are recorded separately.                              |
| Behavior candidates  | 37,014 test or suite labels and 306 route calls | Literal labels with file and line, including skipped tests, nested suites and middleware. These are starting points for tracing behavior.                                                  |

Columns can overlap. JS/TS scans skip generated candidates and fixtures. Path accounting includes both. The two gitlinks under `ghost/content/themes/` are [Source](https://github.com/TryGhost/Source/tree/3755d8b7f1d62d952f880867b8088cd7a4c584f7) and [Casper](https://github.com/TryGhost/Casper/tree/a3f491463f08d3be5315c516097831b6e9a4724d). Their recorded revisions count once each. Their separate trees are outside this inventory. The reference image supplies Source 1.7.7. The test fixture named Source reports 1.0.2.

## Follow a result

The local JSON has `patterns`, `packages`, `modules` and `files` alongside `summary`. Start with the Admin route and a browser test, then follow the [publish trace](publish.md).

```sh
node -e "const i=require('./reference/.local/inventory.json'); for (const f of i.files) for (const e of f.entries) if (e.label.includes('publish only puts') || e.label === '/posts/:id') console.log(f.path, e.line, e.kind, e.label)"
node -e "const i=require('./reference/.local/inventory.json'); console.table(i.packages.find(p => p.dir === 'ghost').runtime.filter(d => ['better-sqlite3','knex','express-hbs'].includes(d.name)))"
```

Each package retains version specifications, including catalog references. A workspace protocol or matching package name is a resolution clue. This pass does not install packages, resolve transitive versions or establish runtime reachability. For example, an editor library can be part of the browser bundle even when its name appears only under development dependencies.

File signals count textual references to filesystems, processes, databases, networking, native libraries and dynamic loading. Aggregates include test code. Comments, strings and client code can match. Dynamic routes, aliases and parameterized test names can be missed. Use actual source and observable tests before treating a match as a compatibility problem.

## Local Worker measurements

After the [frozen workspace install](../../docs/workspace.md), run `node migration/inventory/probe-worker.mjs`. It uses Wrangler's installed Miniflare with the application's compatibility settings, without loading the application or contacting a deployed Worker. With workerd 1.20261216.1, date `2026-12-16` and `nodejs_compat`, the same request produced these results.

| Operation                                          | Observed    | Implication                                                                                                                                                                                                 |
| -------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Write then read under `/tmp`                       | `ok`        | Basic scratch I/O works in one request. Persistence between requests remains untested.                                                                                                                      |
| Recursively create `/var/lib/ghost/content/images` | `EPERM`     | The directory creation needed by `ghost/core/server/adapters/storage/LocalStorageBase.ts` failed at the reference path. Exercise durable writes and reads through R2.                                       |
| Construct a function from a string in the request  | `EvalError` | This operation fails at runtime. The Handlebars compile path in `ghost/core/frontend/services/theme-engine/engine.js` needs attention under [ADR 0009](../../docs/adr/0009-render-themes-with-liquidjs.md). |

These probes exercise individual operations. The full storage adapter, Handlebars, D1, R2 and other bindings were not run here. See [the risk analysis and open rulebook decisions](worker-risks.md) for the untested branches.

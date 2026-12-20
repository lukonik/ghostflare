# Migration manifest

Use the [manifest](../manifest.json) to look up a source group, its providers and its saved work. Start a session with the [latest handoff](../sessions/) and [live issue checks](../../prompts/session.md#preflight). The [phase table](../../prompts/README.md) determines which work may start. A dependency wave alone never authorizes an issue.

## Check the baseline

From the repository root with Git, [Node and pnpm](../../docs/workspace.md), run the following commands. No Ghost installation or running publication is required to build the map.

```sh
pnpm install --frozen-lockfile
node reference/checkout.mjs
node migration/manifest/generate.mjs
node --test migration/inventory/generate.test.mjs migration/manifest/generate.test.mjs migration/manifest/graph.test.mjs
```

The default check reads the pinned Git objects, verifies the [Phase 1 table](../inventory/modules.tsv) and inventory digest, rebuilds the map in memory and checks the saved file. It exits nonzero for stale data, missing or duplicate entries, invalid records, unmapped gaps, unresolved workspace names or cycles. An explicitly undecided operation is valid planning data. It stays in `gaps.pending` and prevents completion.

## Read the map

Each `modules[]` row covers one nearest-package group. Its stable ID is its directory, with `(root)` for the remaining files. Two non-workspace templates share a package name. Joining by name would merge them. The 69 rows cover all 10,202 paths exactly once. They include 59 workspace packages, the root, an i18n script, two templates and six fixture themes.

- `source` identifies the pinned package manifest. `paths` and `tests` count owned paths and test paths. The two `gitlinks` belong to `ghost`. Their separate revisions and operations distinguish them from the Casper and Source fixtures. Their external trees have not been scanned.
- `dependencies.runtime` and `dependencies.development` point from consumer to provider ID. At this pin all local declarations use `workspace:` with an exact workspace package name. Runtime includes ordinary, optional and peer declarations. Development includes tools and browser code such as Koenig's editor dependencies.
- `dependencies.external` counts the 1,134 other direct declarations by kind across the map. Look up their names, version specifications or catalog references in the [local inventory](../inventory/README.md#follow-a-result). External declarations do not become local edges. Transitive packages, successful installation and runtime reachability need separate checks.
- `graph.waves` puts providers first. All groups in a wave can be examined independently with respect to the declared edges. The six waves contain 18, 28, 12, 5, 4 and 2 groups. The 196 edges include 68 runtime and 128 development declarations. The pinned lockfile links 190 of them. Three development edges per excluded template account for the other six.
- `graph.cycles` lists strongly connected groups, including self-loops. `graph.missing` names unavailable providers and their consumers. `graph.blocked` includes all affected downstream groups. The generator rejects a broken graph before writing. Independent paths still appear in the in-memory analysis.
- `gaps.register` maps [gap and exception IDs](../gaps.md) to affected groups. `pending` names undecided classifications. `unassigned` lists groups without issue links. `unassignedOperations` finds explicit empty issue lists within groups. For example [G11](../gaps.md#g11) has no issue even though other work in `ghost` does.
- `gaps.noTestPaths` lists the 15 groups without a local test path. Another group may cover them. `signalPaths` counts 1,215 distinct source paths across 39 groups with [lexical risk signals](../inventory/README.md#follow-a-result), excluding tests, fixtures and generated candidates. These include browser and build code. Inspect matches before treating them as runtime incompatibilities.

### Find eligible work

1. Check the earliest unfinished phase, open issue and native blockers. Require evidence on main for each completed prerequisite. After #6, [#7](https://github.com/lukonik/ghostflare/issues/7) covers the parity harness. Verify its live state before beginning.
2. Find groups by `work.issues` and follow their provider IDs. For example, the first command below finds #7's groups. The second follows an editor dependency and the third locates each pending decision.
3. For whole groups, the summary's `dependencyCandidates` lists assigned, decided, planned or in-progress groups whose transitive providers are complete. Check open gaps and live issue scope before starting. For a narrower scenario, trace only the required operations and interfaces through the [publish example](../inventory/publish.md#how-the-action-reaches-the-reader). Keep a partially exercised group open.

```sh
node -e "const m=require('./migration/manifest.json'); console.log(m.modules.filter(r=>r.work.issues.includes(7)).map(r=>r.id))"
node -e "const m=require('./migration/manifest.json'); console.log(m.modules.find(r=>r.id==='koenig/koenig-lexical'))"
node -e "const m=require('./migration/manifest.json'); for(const {id,work} of m.modules) for(const u of [work,...(work.operations??[])]) if(u.classification===null) console.log(id,u.operation??'',u.decisionNeeded)"
```

Package waves omit important behavior. At the pin, the `archive` target in `ghost/package.json` needs the Admin build. The browser in `clients/admin-x-framework/src/api/posts.ts` calls routes in `ghost/core/server/web/api/endpoints/admin/routes.js` over HTTP. Both directions matter to the publishing scenario. The frontend proxy in `ghost/core/frontend/services/proxy.js` calls server endpoints in process with viewer context. Compare the two public reads separately. A wildcard invalidation header still needs a warm-cache check under [G06](../gaps.md#g06).

## Save work and regenerate

Edit only the affected `modules[].work` objects in [manifest.json](../manifest.json). Keep each `id` stable. Use the [rulebook](../rulebook.md#classify-the-module) to refine proposals as implementation changes.

- Set `classification` to `port`, `reuse`, `adapt`, `replace` or `retire`. Give a `target` or, for retirement, a `rationale` explaining behavior ownership and verification or why there is no behavior to carry forward. For an open choice, use `null`, a provisional target, `decisionNeeded` and a relevant gap.
- Split mixed work into `operations` with an exact owned `path`, named `operation` and its own decision. Keep scope in `issues` and `gaps` on the group. An operation can narrow those lists. Set `issues` to `[]` for an unassigned operation. An issue link identifies related work and does not expand the ticket.
- Use `planned`, `in-progress`, `blocked` or `complete` for `status`. Append sanitized strings to `evidence` and `review` linking the relevant operation, commit, Ghost and Worker outcomes, approved differences and independent review. Preserve earlier results. Unassigned work holds back the whole group, including when a single operation lacks a ticket. A group needs all applicable checks and decisions before completion. The tool checks record structure. Reviewers verify the evidence.

```sh
node migration/manifest/generate.mjs --write
node migration/manifest/generate.mjs
git diff -- migration/manifest.json
```

Regeneration keeps each `work` object by ID and replaces derived fields. The tests reorder records with saved progress, regenerate twice and compare bytes. They also remove an entry and inject a missing provider and cycle. If a row is lost, recover its work from Git or the last reviewed copy before retrying. A changed inventory needs explicit reconciliation before reusing any evidence. Keep [detailed upstream output](../inventory/README.md#regenerate) local.

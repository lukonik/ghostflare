# Release reviews

**[22 December 2026 · No-go for d9cfa0e](d9cfa0e.md)** · With 101 posts and 101 pages, all three listings agree at a limit of 100. At 101, the Worker refuses both pages while Ghost caps the request and serves every row. The mobile file card also failed its height check in all five runs on each site.

[22 December 2026 · No-go for fc4832d](fc4832d.md) · Three listings ignore the requested title order. Both Admin listings return extra fields. The [previous blockers](1744369.md) also remain open under [#45](https://github.com/lukonik/ghostflare/issues/45).

[22 December 2026 · No-go for 1744369](1744369.md) · Two-way installation isolation and separate stale edit and publication checks.

## 21 December 2026 · Original decision

**No-go for self-hosted release.** [Ghostflare `4b3891a301479328a3ad162fa727fb0509965696`](https://github.com/lukonik/ghostflare/commit/4b3891a301479328a3ad162fa727fb0509965696) acknowledges a privacy setting it does not retain, rejects valid drafts and serves incorrect archives from uploaded themes. Existing clients also encounter missing endpoints and different browser and pagination contracts. Keep [#45](https://github.com/lukonik/ghostflare/issues/45) open.

The comparison target was [Ghost 6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`](https://github.com/TryGhost/Ghost/tree/a52d8d396e3f39618fc704244f0bf5e925f25dd5), SQLite and bundled Source 1.7.7. The [pinned container](../../reference/compose.yaml), checkout and reference smoke check agreed. The only approved difference is [X01](../gaps.md#x01). Authors must port templates to LiquidJS. Readers still require equivalent routing, pagination, content and access. No new exception, tag, deployment or release was made.

[All 95 outstanding checks](coverage.md) · [Original fixtures and acceptance criteria](../audit/follow-ups.md) · [Merged work and tests](../audit/evidence.md) · [Reproduction](#reproduce)

## Release blockers reproduced on this candidate

The [audit probe](../audit/content.mjs) ran on fresh publications, using each site's own Owner session and Content key. The two normal runs agreed on all 24 observations. The intervening changed run failed specifically on `Keyed post protocol differs`. The script checks positive controls and prints the other observations. Interpret the rows even when the command succeeds.

| Action | Ghost | Ghostflare | Consequence |
| --- | --- | --- | --- |
| G12g · Set a site password, enable privacy and reread settings | PUT 200, flag true | PUT 200, flag absent | [Settings](../../apps/worker/src/auth/settings.ts) ignores these fields. An Owner cannot rely on the success response. Private navigation, feeds and discussions still need separate checks. |
| G03d · Create and reopen a paragraph, then an extended H2 | Both 201, expected node types and opening tags | Paragraph 201, heading 422 | A supported Ghost draft cannot be saved. Keyboard insertion needs its own check. |
| G05b · Activate [five-post uploads](../audit/theme.mjs) with six articles across two tags | Titles 6–2 on page one, 1 on both second pages, 5/3/1 on North and 404 on page 999 | All five requests returned 200 and titles 6–2, twice | Older articles disappear from the uploaded collection. Bundled Source uses a different path. |
| G12a · Cross-origin GET, HEAD and OPTIONS for pages, authors, tags, settings and tiers | 200, 200, 204 with wildcard origin | 200, 405, 405 without wildcard origin | Browser clients lose supported methods and headers. Posts gave 200, 200, 204 with the wildcard on both. |
| G12b · GET newsletters, recommendations and three search indexes for posts, authors and tags | Five 200s | Five 404s | The keyed reads are missing. Both returned 404 for a nonexistent offer, leaving a valid offer untested. |
| G12c · Request `limit=101` for Admin posts, Admin pages and Content pages | Three 200s | Three 400s | Valid listing requests fail. The probe checks status only. Ordering, capped counts and projected fields remain separate. |
| G01a · Replace an existing draft through Admin with 2,030,090 combined UTF-8 bytes of Lexical and rendered HTML | 200 and exact new document | 422 ValidationError and exact previous document | A writer cannot save this revision. The previous draft survives intact. |

The new [G01a comparison](large-post.mjs) uses the [storage fixture](../../packages/parity/test/storage.test.ts) through HTTP on both systems. In two repeats both saved and reopened 1,995,090 bytes exactly. Only Ghost accepted the next edit. Both rejected stale publication with 409 `UPDATE_COLLISION`, retaining the last successful revision as a draft. The final equality assertion failed on the larger edit in both runs. This confirms the [D1 size difference](../../packages/database/test/posts.test.ts) at the user-facing API.

### Other required work

- **Mail and subscriptions.** [Staff verification](../../apps/worker/src/auth/mail.ts) and [member links](../../apps/worker/src/members/index.ts) accept loopback mail sinks only. [Bulk delivery](../../apps/worker/src/posts/delivery.ts) requires a loopback publication and receiver and synthetic recipients. A provider for self-hosted deployments is still required. The audience is snapshotted earlier than in Ghost. A known refusal and retry cannot prove recovery after a lost receipt. Prelinked single-plan billing leaves checkout, invoices, gifts and multi-plan changes open.
- **Coverage.** The [inventory](../inventory/README.md) reconciled 10,202 paths, both gitlinks, 69 groups and 359 operations. No missing path, duplicate, unresolved provider or cycle was found. The [manifest](../manifest.json) still has 41 planned and 28 in-progress groups, zero complete, six pending decisions, 16 unassigned groups and 17 explicitly unassigned operations. These counts overlap. The [static census](../audit/routes.mjs) found no mapped candidate for 201 of 329 selected method and path pairs, including optional and maintenance paths. The other 128 include partial implementations.
- **Scope and limits.** [G01–G18](coverage.md) remain open, including editor families, export, account recovery, optional services and hosted behavior. Real mail, live charges, hosted limits, distributed contention, MySQL relay behavior and external assets beyond the fixtures were outside this local run. [Publication import and unchanged Handlebars themes](../../docs/specs/ghostflare-migration.md#out-of-scope) are excluded.

## Acceptance record

[Issues #1–44](https://github.com/lukonik/ghostflare/issues?q=is%3Aissue+is%3Aclosed) each have two acceptance criteria, one evidence comment and completion reason `completed`. The 39 distinct work commits cited by those comments are ancestors of the candidate and appear in the handoffs. The checkboxes in the original templates remain blank. The review used the results and their stated limits. The only native prerequisite for #45 is [#44](https://github.com/lukonik/ghostflare/issues/44#issuecomment-7922831059).

| Scope | Evidence checked and limits |
| --- | --- |
| #1–6 | [Workspace, pin and resumption](../sessions/phase-0.md), [inventory](../sessions/phase-1.md), [rules](../sessions/phase-2.md) and [dependency map](../sessions/phase-3.md). The rebuilt digest matches. Pending classifications remain explicit. |
| #7–17 | [Calibration](../sessions/phase-4.md), [publishing pilot](../sessions/phase-5.md) and [refinement](../sessions/phase-6.md). The access checks below separate ordinary URLs from previews and direct media. |
| #18–43 | All [26 batches](../sessions/phase-7.md) have implementation and review evidence. The [scenario index](../audit/evidence.md) links #7–43 to all 66 comparison files and matches the live comment IDs and work commits. The candidate suite includes later additions for credentials, unchanged clients, analytics, webhook outcomes and installation. |
| #44 | [Phase 8](../sessions/phase-8.md) accounted for the inventory and scoped follow-ups. Only migration records and audit tools changed since [the audited implementation](https://github.com/lukonik/ghostflare/compare/7663d15...4b3891a). Every [proposal](coverage.md) still has unmet acceptance criteria. |
| #45 | The candidate reruns, additional comparison and open work support a no-go. Keep the issue open for the next candidate. |

### Self-hosted installation

[Installation](../../packages/parity/test/installation.test.ts) passed on separate Ghost volumes and on separate local Wrangler stores. A clean export containing only workspace files, `apps/` and `packages/` also passed the offline frozen install, build and Worker rehearsal with Docker pointed at an unavailable endpoint. The Worker test starts two local servers, runs D1 migrations, provisions distinct secrets and only allows the browser to request its own publication. The existing reference remained outside that test.

Both owners retained separate settings and drafts after the first site restarted. Its published article remained available on Source and the Content API, with the uploaded PNG retrievable. The second site returned 404 for the first draft ID, article and upload, and omitted that draft from its listing. In the clean export, adding the first draft to a copy of the second listing failed with `Second listing exposes the first draft`. The restored comparison passed. This establishes one direction of isolation for these resources. Reverse isolation, a restart of both stores and upgraded deployments remain in G13b.

## Comparison results

**First runs and retries.** The 66 Ghost files ran in four concurrent groups with serial execution within each. Of the 81 cases, 72 passed, three failed and six were Worker-only skips. A tier fixture could not bind port 2373 because another group held it. A profile website field timed out on reload. The media test saw no cards in the reopened editor after verifying the saved Lexical document. All three files passed separately without changes, covering all 75 applicable cases across attempts. The media failure occurred at a different step from the earlier video marker timeout. Neither result establishes a reliable unattended run.

**Worker.** Across 65 files, 79 of 80 tests passed on the first run in 355.85 seconds. The image test timed out waiting for the Image slash menu before upload and passed when rerun separately. The suite excludes Ghost-only storage. The six Worker-only cases cover canceled video insertion, Source settings, stale Portal controls, more than 100 newsletters, grant controls and throttled delivery. No timeouts or assertions were changed.

**Workspace.** Frozen install, Vite build, typecheck, lint, formatting, 17 inventory and manifest tests and the audit index passed. Vite warned about large chunks. During concurrent runs the database key test hit its five-second timeout, then the unconfigured preview did the same in the clean export. A complete isolated `pnpm test` passed all 137 database and 37 Worker tests, including the preview's 200 smoke page and 503 Admin setup.

### Pilot and clients

- Staff sign-in, device verification, invalid credentials and logout ran separately from a member session at the same address. Member sign-out left the staff session intact. A private draft reopened with its document and preview while ordinary public reads withheld it.
- The [image lifecycle](../../packages/parity/test/image.test.ts) rejected an upload, recovered the draft, retained the edited card through preview and publication, switched themes, then withdrew and republished for members. The [theme tests](../../packages/parity/test/themes.test.ts) retained the active site after invalid input. This covers selected templates only.
- The [restricted](../../packages/parity/test/restricted.test.ts), [withdrawal](../../packages/parity/test/withdrawal.test.ts) and [second-reader](../../packages/parity/test/cache.test.ts) comparisons exercise anonymous-first and member-first orders, raw HTML, DOM and keyed responses. The Worker asserts cache MISS then HIT on shared responses and BYPASS on personalized reads. Ghost checks repeated reads. Withdrawal removed the article from listings and returned 404 at ordinary slug reads while staff could reopen and edit. A delayed fill racing a distributed write remains untested.
- On both targets, adding protected text to a copied anonymous response and restoring the title in a copied withdrawn listing each failed its intended assertion. Both restored checks passed on both targets. Run `pnpm parity test/restricted.test.ts test/withdrawal.test.ts --mode changed --reporter=verbose` and then repeat without `--mode changed`.
- The unchanged [Content](../../packages/parity/test/content-client.test.ts) and [Admin](../../packages/parity/test/admin-client.test.ts) clients cover selected filters, projected fields, edits, stale writes and permissions with target-issued credentials. Their post workflows do not establish support for every endpoint. The successful comparisons include deliberate assertions of known differences, including the analytics outage UI and retained uploads after a failed thumbnail.
- **Inherited behavior.** A previously published UUID still opens a shared preview after withdrawal. Known media URLs remain public. These are distinct from stale listing or slug responses. Preserve the two reference 500s for explicit Author visibility and an integration requesting a personal token, SQLite's combined newsletter ratio of zero and the two webhook 410 modes as [baseline observations](../audit/README.md#behavioral-evidence-and-limits).

### Visual review

The independent reviewer matched 18 fresh Playwright pairs by viewer, state and viewport in ignored `packages/parity/test-results/`. Rerun the named files to regenerate the `ghost-` and `worker-` PNGs.

| Suite and stems | Findings |
| --- | --- |
| `image` · `pilot/{public-home,public-post,denied-post,member-post}` at 1280 and 390 | Public and member views showed the paragraph and ferry image. Both denied views withheld them. The Worker added discussion controls where Ghost showed the footer. The cover was unavailable on both homepages. The captures cannot establish why discussion controls differed. |
| `admin-interactions` · posts-1280, navigation-390 and `admin-editor` · settings-1280, preview-390 | Search, Network, Help, sort and several post settings were missing from the Worker captures. The Web preview text agreed. Share and close controls differed. |
| `publication-analytics` · overview and provider-failure at 1280 × 720 | The Worker omitted growth and member controls and offered Retry on failure. Ghost showed an empty chart and zeros. |
| `newsletter-preview` · audience-1280, email-mobile-390 | Selection agreed. The Worker showed delivery off where Ghost offered publication and email. Compare equivalent delivery configuration separately. Mobile test-send and sharing controls differed. |
| `member-portal` · account-1280, choices-390 | Saved choices agreed. The account backdrop and confirmation placement differed. Ghost's toast obscured the heading in the captured frame. |

## Reproduce

Use full Git history, Node 26.15.0, pnpm 11.25.0, Chrome, Linux containers and Docker Compose 5.8.1. Follow the [workspace](../../docs/workspace.md), [reference setup](../../docs/reference.md) and [fixture guide](../../packages/parity/README.md). Use disposable loopback resources and no development credentials. Start with `PARITY_TARGET` and `PARITY_WORKER` unset. Leave ports 2594 and 2596 free in addition to the suite ports.

Use a clean checkout of `4b3891a301479328a3ad162fa727fb0509965696`. Copy only the [original large-post.mjs](https://github.com/lukonik/ghostflare/blob/a6024138c50de726a58e4e6e5c36be0935a7e2e1/migration/release/large-post.mjs) into `migration/release/` in that checkout. The application, dependencies and original suites must stay at the candidate revision. Run from the repository root in PowerShell.

```powershell
pnpm install --frozen-lockfile
node reference/checkout.mjs
node reference/smoke.mjs
pnpm build
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
node migration/inventory/generate.mjs --details
node migration/manifest/generate.mjs
node --test migration/inventory/generate.test.mjs migration/manifest/generate.test.mjs migration/manifest/graph.test.mjs
node migration/audit/check.mjs
node migration/audit/content.mjs
node migration/audit/content.mjs --changed
node migration/audit/content.mjs
node migration/release/large-post.mjs
pnpm parity --reporter=verbose
$env:PARITY_WORKER = "1"
try {
  pnpm parity --exclude test/storage.test.ts --fileParallelism --maxWorkers=2 --reporter=verbose
} finally {
  Remove-Item Env:PARITY_WORKER
}
```

Run the commands individually. The altered audit control should exit 1. The large draft comparison also exits 1 on this candidate because of a real difference. Compare all observations and report failed attempts alongside retries. Use the default serial Ghost suite to avoid shared ports. Rerun an individual file with `pnpm parity test/NAME.test.ts --reporter=verbose` against the relevant target.

For the standalone check, export `apps/`, `packages/`, root package and workspace files, lockfile and TypeScript and tool configurations from the candidate. Use a populated pnpm store, `pnpm install --offline --frozen-lockfile`, then `pnpm build`. Set `PARITY_WORKER=1` in that shell and follow the [installation control and restoration](../../packages/parity/README.md#compare-independent-installations). No upstream checkout is required.

**Recheck with [`@prompts/phase-9.md`](../../prompts/phase-9.md).** Give any implementation work explicit scope and a phase assignment. Require reviewed fixes or narrowly approved deviations for the regressions, resolve remaining required work and rerun the comparisons on the new revision. Passing the existing suites alone cannot change this decision.

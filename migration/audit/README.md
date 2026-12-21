# Phase 8 · Inventory and parity audit

**The port still has release blockers.** This is the audit for [#44](https://github.com/lukonik/ghostflare/issues/44), comparing [Ghost 6.85.0](https://github.com/TryGhost/Ghost/tree/a52d8d396e3f39618fc704244f0bf5e925f25dd5) with [Ghostflare on main at 7663d15](https://github.com/lukonik/ghostflare/commit/7663d1567328de9fa439d607a76303d29ab5d470) on 2026-12-21. An Owner can receive success after requesting a private publication without the Worker persisting that setting. A valid heading fails to save. Several public API reads and pagination requests diverge. No application code changed during this audit.

[Review the 69 groups](groups.md) · [Trace a scenario to its implementation and tests](evidence.md) · [Reproduce or assign the 95 open proposals](follow-ups.md)

## Carry into #45

Keep every open proposal and the [gap register](../gaps.md) in the release review. Start with G12g, G03d, G05b and G12a–c below, then check the large-document boundary (G01a), distributed access changes (G06a), entitlement and checkout flows (G09), and delivery recovery (G08). The [release issue](https://github.com/lukonik/ghostflare/issues/45) needs its own candidate and reruns. Neither closing #44 nor passing a subset approves a deviation. [X01](../gaps.md#x01) permits the LiquidJS input format alone. Publication import, a second runtime and unchanged Handlebars themes remain [out of scope](../../docs/specs/ghostflare-migration.md#out-of-scope).

### New paired evidence

The [local probe](content.mjs) creates a fresh installation of each target on loopback, completes setup with the same synthetic Owner, reads each site's own Content key and signs in separately for Admin requests. IDs, credentials and origins stay local to their fixtures. The Content GET, HEAD and OPTIONS matrix uses an unrelated Origin header. The results below repeated on fresh installations. Altering a copy of the Worker post result failed the named protocol assertion. The restored run passed its controls and showed the same differences.

| Request or action | Pinned Ghost | Built Worker | Impact |
| --- | --- | --- | --- |
| Save the site password and enable privacy. Reread Admin settings. | 200, then `is_private=true` | 200, then no flag | **G12g**. [Settings](../../apps/worker/src/auth/settings.ts) skips both fields. A successful response cannot be relied on to enable site privacy. The readback tested configuration only. Site navigation, feeds and private discussion still need their own comparison. |
| Save a paragraph and a second draft with an extended H2. Reopen successful creations with Lexical and HTML. | 201 for both, with retained types and rendered tags | 201 for the paragraph, 422 for the heading | **G03d**. [Rendering](../../apps/worker/src/posts/lexical.ts) accepts only a subset of editor nodes. This reproduced the API refusal. Test keyboard insertion separately. |
| Browse Admin posts, Admin pages and Content pages with `limit=101` | All 200 | All 400 | **G12c**. Ghost caps large limits. [Admin](../../apps/worker/src/posts/admin.ts) and [public pages](../../apps/worker/src/posts/public.ts) refuse these requests. The probe checked status, leaving ordering and response projection open. |
| Content posts with GET, HEAD and OPTIONS | 200, 200, 204 with wildcard origin | Same | Positive control for the key and browser protocol. |
| Repeat on pages, tags, authors, settings and tiers | 200, 200, 204 with wildcard origin | 200, 405, 405 without it | **G12a**. A server-side GET can work while the browser contract fails. |
| Repeat on newsletters, recommendations and the posts, authors and tags search indexes | 200, 200, 204 with wildcard origin | 404, 405, 405 without it | **G12b**. Five missing reads. The [keyed dispatcher](../../apps/worker/src/posts/public.ts) has no corresponding branches. |
| Activate uploads set to five articles per page. Read the first page, second page, author page two, a tag and page 999 twice. | Titles 6–2 on page one. Both second pages had title 1. North had 5, 3 and 1. Page 999 returned 404. | Every request returned 200 and titles 6–2. | **G05b**. [Paired uploads](theme.mjs) use Ghost’s collection loop and the available Liquid five-post query. The Worker lacks an equivalent paged collection in this branch. This does not affect the separate bundled Source result. |
| Repeat with an absent offer | 404, 404, 204 with wildcard origin | 404, 405, 405 without it | **G12a–b**. The shared GET status establishes nothing about a valid offer. A populated fixture remains necessary. |

For the theme comparison, remove the disposable Ghost starter post and publish six articles, one per day, alternating South and North. Restore bundled Source before the settings probe. The paired uploads test the available way to list posts on each side. The generic Liquid query exposes no current page or route-derived archive filter. The query can specify a literal tag. This is a missing theme capability under ADR 0009, outside X01. See the pinned collection controller in `ghost/core/frontend/services/routing/controllers/collection.js`.

The relevant upstream cases are `ghost/test/e2e-frontend/private-comments.test.js`, `koenig/kg-lexical-html-renderer/test/headings.test.ts`, the Admin and Content `max-limit-cap.test.js` suites and `ghost/core/server/web/api/endpoints/content/routes.js`. The audit records regressions relative to the pin. It does not attribute their introduction to a particular batch.

## Inventory reconciliation

Rebuilding from Git reproduced the [inventory digest](../inventory/README.md#regenerate) and table exactly. All 10,202 paths have one owner. They include 2,965 test paths, 459 fixture paths and two theme gitlinks. The 59 workspace packages plus ten other groups form six dependency waves, with 68 runtime and 128 development edges, 1,134 external declarations, no missing providers and no cycles. The [package table](../inventory/modules.tsv) assigns 3,971 paths to core and 327 to the separate end-to-end group. The other 67 groups own 5,904 paths.

| Manifest record | Reconciliation |
| --- | --- |
| 28 in progress, 41 planned, zero complete | 8,907 paths in partially exercised groups and 1,295 in planned groups. No path count measures behavior. The 43 prior completions cover their individual acceptance criteria. |
| 69 group decisions | 8 port, 25 reuse, 17 adapt, 13 replace, 5 retire and 1 undecided. The [five retirement rationales](groups.md) cover developer infrastructure. Golden email, diagnostics and retirement review remain open. |
| 359 operation decisions | 207 port, 20 reuse, 60 adapt, 67 replace and 5 undecided. The [operation index](check.mjs) joins these to scenarios, including the 32 earlier broad records. Unassigned scope stays separate. |
| 16 unassigned groups, 17 explicitly unassigned operations and 6 pending decisions | The counts overlap. [Group notes](groups.md#reading-individual-operations) identify the decisions and remaining card families. The audit leaves the assignment lists unchanged. |
| 15 groups without their own test paths | A test can live in a consumer. The 37,014 upstream labels, 306 route calls and 1,215 paths with lexical risk signals are leads. No individual test execution or parity is inferred from these totals. |

### API coverage

The [route census](routes.mjs) reads literal method declarations from the pinned Admin and Content routers and the member app, account, comments and announcement routers. It includes the nested apps router separately and collapses conditional duplicates of Admin logout and member account read. A candidate means a corresponding branch was identified in the reviewed Worker, including limited handlers and explicit refusals. The script checks the mapping against the pin and file paths. It cannot prove an endpoint works or detect an implementation change within a file.

| Router | Declarations | Distinct method and path pairs | Candidate handlers | Without a candidate |
| --- | ---: | ---: | ---: | ---: |
| Admin | 259 | 258 | 92 | 166 |
| Optional Admin apps | 8 | 8 | 0 | 8 |
| Content | 20 | 20 | 14 | 6 |
| Members including comments | 44 | 43 | 22 | 21 |
| Total | 331 | 329 | 128 | 201 |

Each of the 201 unmatched pairs has a proposed comparison in `--routes`. This count includes optional configurations and maintenance routes requiring a scope decision. The earlier inventory uses a different textual scan. This census excludes mounts, middleware, generated HEAD and OPTIONS, magic-link exchange, public theme routing and Worker-only routes. It cannot substitute for browser or HTTP checks. For example, [members](../../apps/worker/src/auth/audience.ts) has a narrow update path, [comments](../../apps/worker/src/comments/index.ts) explicitly refuses DELETE, and the settings handler accepts only selected keys.

## Behavioral evidence and limits

The [scenario index](evidence.md) covers all 66 comparison files. Use the original issue comments and handoffs for the full expected and observed responses. The following distinctions affect release review.

- **Identity and clients.** Unmodified Admin and Content clients exercised post reads and edits, signing, projections, status errors and stale revisions. Separate same-email sessions, challenge rotation, role changes, integration ownership and member logout have scoped evidence. Account recovery, built-in integrations, custom fields, staff presence, optional auth and broader contracts remain open. Matching error bodies for one resource do not establish the full schema.
- **Billing and delivery.** The signed subscription fixture starts with a linked customer and one plan. It exercises retries and cancellation. Prelinked products and complimentary grants from staff do not prove checkout, invoices, gifts or multi-plan reconciliation. A controlled newsletter refusal followed by retry submits only the remaining message. The outbox snapshots selection at publication. Ghost prepares it in the send job. Late additions, lost receipts, scheduled email and the MySQL relay remain open. Publication webhooks test post events only.
- **Inherited behavior.** Ghost returns 500 for an Author adding explicit visibility and for an integration requesting a personal token. The Worker reproduces those outcomes. SQLite's combined newsletter ratio truncates to zero where separate reports return 0.5. Default webhook transport retains a 410 destination while the alternate removes it. A saved published post UUID still opens a shared preview after withdrawal. These observations explain the expected checks. They confer no new approval.
- **Other differences.** Ghost reopens the 2,030,090-byte fixture that D1 refuses. Null revision and metadata handling, stricter role changes, supported markup, upload recovery, page UUIDs, scheduling tolerance, exact webhook origins, redirects and multiple visual states differ. The [register](../gaps.md) retains details and previous results. The pilot PNG and published post UUID discrepancies were corrected in #25 and #39 respectively. Page and relation UUIDs remain separate.
- **Installation.** Two disposable Ghost volumes and two local Wrangler stores exercised separate Owners, a published article, a PNG, a private draft and a restart. #43 also recorded an offline Linux run without Ghost. Only local installation and the tested direction of isolation are established. Hosted resources, upgrades, MySQL startup, welcome mail and optional setup fields remain open. Ghost seeds starter content and the Worker starts empty.
- **Environment and harness.** External browser assets were restricted. The isolated reference did not load Sodo Search for interactive comparison. Miniflare has known animation encoding limits. Real mail, billing, hosted limits and distributed contention were not exercised. The intermittent media-card marker failure occurred before upload on Ghost. Track the harness reliability issue separately. Video delivery was never reached on those attempts.

### Independent visual review

The visual reviewer matched these 19 fresh pairs by actor, state and viewport under ignored `packages/parity/test-results/`. Each stem has a `ghost-` and `worker-` prefix. Comparisons excluded credentials, generated IDs and port numbers. Rerun the listed suites for local captures.

| Suites and PNG stems | Observations |
| --- | --- |
| `publishing` and `image` · `source/home` and `pilot/{public,denied,member}-post`, each at 1280 and 390 | Title, byline, image and denial prompt aligned closely. The denied pair withheld body and image. Worker showed discussion controls after public and member images where the Ghost capture reached the footer. External assets were blocked and the cover was unavailable. Check a fully loaded comments state and cover separately. |
| `admin-interactions` · navigation-390, posts-1280, tag-validation-390 and `admin-editor` · settings-1280, preview-390, publish-390 | Analytics, Members and Comments now appear in navigation. Mobile shows Analytics and the preview has Web and Email. Search, Network, Help, sorting, tag controls, toasts, editor settings, focus styling and publication labels still differ. |
| `publication-analytics` · overview and provider-failure at 1280 × 720 | Three visitors and the latest post agree. Ghost has additional growth, live and sharing controls. A provider failure shows zeros in Ghost and explicit Retry in the Worker. |
| `member-portal` · account-1280 and choices-390 | Similar account structure and saved choices. Backdrop, spacing and confirmation differ. A Ghost toast covers the heading in one frame. |
| `newsletter-delivery` · partial-failure-1280 | Both show one of two processed and a retry. Ghost places it in Post analytics and the Worker keeps it with delivery. The subsequent outcome comes from the test. |

## Reproduce

Use the [workspace](../../docs/workspace.md), [reference](../../docs/reference.md) and [fixture prerequisites](../../packages/parity/README.md) with full Git history. The audit used Node 26.15.0, pnpm 11.25.0, Chrome, Docker Compose, SQLite and local Worker bindings. Leave `PARITY_TARGET` and `PARITY_WORKER` unset initially. Keep the detailed inventory, logs and screenshots local.

```powershell
pnpm install --frozen-lockfile
node reference/checkout.mjs
node reference/smoke.mjs
node migration/inventory/generate.mjs --details
node migration/manifest/generate.mjs
node --test migration/inventory/generate.test.mjs migration/manifest/generate.test.mjs migration/manifest/graph.test.mjs
node migration/audit/check.mjs
pnpm build
node migration/audit/content.mjs
node migration/audit/content.mjs --changed
node migration/audit/content.mjs
pnpm parity --reporter=verbose
$env:PARITY_WORKER = "1"
try { pnpm parity --exclude test/storage.test.ts --fileParallelism --maxWorkers=2 --reporter=verbose }
finally { Remove-Item Env:PARITY_WORKER }
```

The audit probe needs port 2594 and a free local Worker port. Run its three commands separately. Expect the changed run to fail with `Keyed post protocol differs`. The normal probe prints both sets of observations and asserts its positive controls. A successful exit does not mean all rows agree. Use `--routes` or `--operations` on the index check to inspect detailed mappings. Run `pnpm parity test/media-cards.test.ts --reporter=verbose` separately on each side to investigate the intermittent marker. See the Phase 8 [session report](../sessions/) for run totals and review.

# Module reconciliation at 7663d15

Each row is keyed by the exact package directory in the [manifest](../manifest.json). The manifest retains path and test counts, upstream paths, classifications, dependencies, target or retirement rationale and prior evidence. The [scenario index](evidence.md) identifies representative merged work, current files and comparisons. See the [proposals](follow-ups.md) for dependencies, reproduction and acceptance. No row certifies a complete group.

**Missing** means there is no direct comparison for the named responsibility, even where an issue or evidence string mentions the group. **Build** refers to the [Phase 0 workspace](../sessions/phase-0.md) and current checks. **Retire** is the recorded rationale, pending formal review. A ticket number is partial evidence for the named slice only. The module classification is a plan where it differs from the implementation below.

| Manifest ID | Evidence | What the evidence supports or leaves open | Follow-up |
| --- | --- | --- | --- |
| `(root)` | #43 | One built workspace and local publication. No separate pointer-release, email inlining or modal patch equivalence. Check elastic and Zod build patches too. | G13b G18b G08b G15g |
| `.github/scripts/i18n-review` | Retire | PR review bot. No runtime translations or publisher-facing entry point. Translation delivery belongs to packages/i18n. | G18a |
| `clients/activitypub` | Missing | Feed, replies and account preferences need a configured social service and UI. | G17a |
| `clients/admin` | #9 #11 #18 #30 #43 | Selected setup, navigation, settings, staff and editor paths. Later batches added reporting, members and discussion. Missing recovery, home redirects and wider controls. | G15a G15b G15c G15d G15e G15f G15g G02c G14a |
| `clients/admin-toolbar` | Missing | Staff sign-in does not exercise the public toolbar, window events or role-aware editor link. | G17c |
| `clients/admin-x-framework` | #26 #30 #34 #35 #37 #38 #41 #42 | Custom API calls and Query hooks cover selected forms, counts, uploads, reports and credentials. The Worker writes through editor/content.ts. Upstream hook reuse is unproven. | G12c G12h G15a G02c |
| `clients/announcement-bar` | Missing | Menu checks omit banner configuration, delivery, preview and dismissal. | G17c |
| `clients/comments-ui` | #36 | Local Source discussion and moderation. Ghost uses a separate browser bundle. Formatting and support actions differ. | G15d G02e G06f |
| `clients/portal` | #10 #29 #31 #32 #33 | Local account, plan status and subscription choices. Reference Portal bundle used for selected reads. Plan actions and address changes remain open. | G16a G16b G16e G09f |
| `clients/shade` | #30 | UI SDK drawer exercised. Other primitives and focus behavior remain partial. | G15g |
| `clients/signup-form` | Missing | Portal signup is a separate flow from embedded forms and referral attribution. | G17c |
| `clients/sodo-search` | #29 | Worker substring search uses public fields. Layout compared. The matching external search script could not run in the isolated reference. | G05g G12b |
| `contracts/_template` | Retire | Uninstalled example schema with placeholder names. No runtime consumer found. | G18a |
| `contracts/app-contracts` | Missing | Installation, scopes, manifests and bridge messages lack paired checks. | G17b |
| `contracts/metafield-types` | Missing | Name and subscription edits do not exercise custom phone or field validation. | G16f |
| `e2e` | #7 #17 #43 | Selected Playwright journeys translated to disposable publications. No wholesale port of the upstream suites. | G18c G13b |
| `framework/foundation` | #43 | Explicit Worker startup and bindings. Dynamic adapter selection, logging and metrics remain partial. | G13b G13c |
| `framework/support` | #8 #23 | Selected date, ID and deferred-work effects. No proof of shared helper reuse or complete error and JSON conversion. | G07a G08e G12h |
| `ghost` | #7–43 | Core behavior spans the entire scenario index. Only scoped evidence applies to each operation. See the route census, six decisions and historical qualifications below. | G01–G17 |
| `ghost/test/utils/fixtures/themes/broken-theme` | Missing | The synthetic invalid upload does not exercise this incomplete package. | G05d |
| `ghost/test/utils/fixtures/themes/casper` | Missing | Casper 5.7.0 fixture, distinct from the bundled gitlink and ZIP. | G05d |
| `ghost/test/utils/fixtures/themes/locale-theme` | Missing | Interpolation and missing keys require paired locale resources. | G05d G05e |
| `ghost/test/utils/fixtures/themes/members-test-theme` | Missing | Member fields and gift reads need a matching template. | G05d G06b |
| `ghost/test/utils/fixtures/themes/source` | Missing | Source 1.0.2 fixture is distinct from the running image. | G05d |
| `ghost/test/utils/fixtures/themes/test-theme` | #20 #27 | Page flags and filtered title lists have analogous checks. Custom collection and podcast output remain uncovered. | G05d G12e |
| `koenig/kg-card-factory` | Missing | Legacy card creation and empty wrappers have no paired result. | G03b |
| `koenig/kg-clean-basic-html` | #24 | Nested Chrome editing only. Worker validates markup separately. No proof of full cleanup equivalence. | G03h |
| `koenig/kg-converters` | Missing | Plain paragraphs do not exercise Mobiledoc conversion. | G03b |
| `koenig/kg-default-cards` | Missing | Legacy web and email card templates lack translated checks. | G03b G08b |
| `koenig/kg-default-nodes` | #24 #25 #26 #32 #34 | Web, upload, preview and email subsets only. Eleven card families plus non-card nodes and per-card controls remain unassigned. | G03c G03d G03e G04e |
| `koenig/kg-default-transforms` | Missing | Nested blocks, lists and alignment require editor transformations and server acceptance. | G03d |
| `koenig/kg-html-to-lexical` | #20 #41 | Only plain paragraphs convert to editable text. General conversion undecided. | G03a |
| `koenig/kg-lexical-html-renderer` | #11 #12 #16 #24 #25 #26 #34 | Worker owns web and email dispatch in posts/lexical.ts. Selected outputs match. Unchanged renderer reuse is unsubstantiated. | G03d G03e G03h G04e |
| `koenig/kg-markdown-html-renderer` | Missing | Versioned anchors, footnotes and loading behavior untested. | G03f |
| `koenig/kg-simplemde` | Missing | No browser proof for Markdown shortcuts and reopening. | G03f |
| `koenig/kg-unsplash-selector` | Missing | Local uploads omit third-party search and image selection. | G03g |
| `koenig/kg-utils` | Missing | No separate version-aware Markdown slug comparison. | G03f |
| `koenig/koenig-lexical` | #11 #12 #24 #26 #30 #32 #34 | Installed Koenig 2.5.5 in Admin. Some cards entered through API fixtures only. Browser insertion, selection and recovery need expansion. | G03c G03d G03e G04d G15c G18b |
| `packages/_template` | Retire | Greeting example used for scaffolding only. No runtime package dependency. | G18a |
| `packages/adapters/cache-base` | #15 #16 #19 #25 #28 #32 #37 | Revision-scoped local responses and selected settings changes. A shared local cache cannot prove distributed invalidation or private leases. | G06a G14a |
| `packages/adapters/jobs-base` | #35 | Newsletter claims and settlement on D1 and Queues only. No general runner contract verified. | G08c G08e |
| `packages/adapters/redirects-base` | Missing | Fixed redirects omit configurable rules and captures. | G12e |
| `packages/adapters/route-settings-base` | Missing | Default archives exercise fixed routes only. No verbatim store or custom YAML proof. | G12e |
| `packages/adapters/scheduling-base` | #23 | Minute ticks replace web callbacks. Timestamp tolerance and other job consumers remain open. | G07a G08f |
| `packages/adapters/sso-base` | Missing | Legacy staff comparison has no configured SSO adapter. | G02d |
| `packages/adapters/storage-base` | #12 #13 #25 #26 #28 #29 | R2 for uploads and themes. No full collision, retention or ZIP lifecycle equivalence. | G04c G05c |
| `packages/adapters/upgrade-base` | Missing | Fresh setup cannot demonstrate upgrade status, job or error semantics. | G13c |
| `packages/admin-api-schema` | #41 #42 | Static and Zod validation for selected posts and webhook requests. Other schemas lack equivalent evidence. | G12c G12d G09d |
| `packages/api-framework` | #18 #39 #40 #41 | Request-specific authorization, query and format logic. Cross-resource errors and headers still differ. | G12a G12b G12c G12h |
| `packages/app-sdk` | Missing | No verified app bridge or scoped client session. | G17b |
| `packages/checkout` | Missing | A prelinked subscription omits the checkout session and branding constraints. | G09b |
| `packages/domain-events` | Missing | Publication delivery uses legacy model events. No evidence for generic subscribers. | G08e |
| `packages/i18n` | Missing | English Source tests omit server resources and widget registries. | G05e |
| `packages/image-transform` | #25 | Images replaces selected Sharp operations. Animation, decoder and hosted results remain open. | G04a G04b |
| `packages/limit-service` | Missing | Individual guards do not establish shared quota semantics. | G13d |
| `packages/metafield-csv` | Missing | No filtered export or header mapping comparison. | G11b |
| `packages/mw-error-handler` | #39 #41 | Selected client errors match. Fallback and other endpoint envelopes are partial. | G12h G12c |
| `packages/nql-string` | Missing | The post parser consumes filters. That gives no direct evidence for the string builder. | G01c |
| `packages/parse-email-address` | Missing | Local recipients omit group syntax and international addresses. | G08h |
| `packages/testing/test-data` | Missing | Fixed synthetic inputs replace some uses. Builder overrides and isolation remain unverified. | G18c |
| `tools/configs/eslint` | Build | Workspace Oxlint replaces lint execution. Rule equivalence is unverified. | G18b |
| `tools/configs/eslint-react` | Build | Browser lint runs. Hook-rule detection needs a negative control. | G18b |
| `tools/configs/oxlint` | Retire | Upstream repository conventions. Local Oxlint owns project checks. Review any behavior-sensitive rules before retirement. | G18a G18b |
| `tools/configs/test-workers` | Missing | Explicit maxWorkers exercises Vitest. It does not exercise the upstream memory-based helper. | G18c |
| `tools/configs/typescript` | Build | Strict project configurations check packages independently. Upstream config replacement needs review. | G18b |
| `tools/configs/vite-public-app` | Missing | Worker build alone gives no evidence for embeddable widget globals or asset names. | G18d G17c |
| `tools/configs/vitest` | #7 | HTTP and browser suites discovered with a deliberate comparison failure. Review outstanding upstream suites. | G18c |
| `tools/gx` | Retire | Contributor CLI. Disposable harness startup substitutes for the #7 workflow. The golden post email obligation remains. | G18a G08b |
| `tools/scripts` | #43 | Offline build and clean local startup. No general packaging, CI or release automation proof. | G13b G18d |

## Reading individual operations

Run `node migration/audit/check.mjs --operations` for the local join. It lists each pinned operation, decision, specific scenario references or unassigned scope, and its group's follow-ups. The [manifest](../manifest.json) stores the operation-specific path and target. Group defaults never stand in for proof of an individual behavior. In particular, five planned groups have evidence text describing adjacent work only. These are route settings, domain events, NQL construction, test data and the test-worker helper.

For the 32 older operations without a narrower issue list, the audit maps only the relevant slices. At the root, the caret, CSS inlining and modal patches have no direct proof. The Admin routes and provider are covered in part by #30, owner access by #9 and #43, autosave by #11 and #17 and post writes by #11 and #41. In core, #43 covers the listener replacement, #29 selected routing, #9–10 and #40 identity, #18 writer permissions, #8 and #41 persistence, #24 selected web rendering, #12 and #26 uploads, #13 and #28 Liquid activation and layouts, #16 and #32 access and excerpt selection, #34 email and #33 billing. The audit reclassified the local search and renderer as replacements, and the post write as a port. These decisions describe the current code and leave the original proposals and limitations in review history.

The **17 explicitly unassigned operations** are Casper, site export, host upgrade, presence, the eleven card families in G03c, per-card audiences and non-card nodes. Earlier counts included the public preview and two email cards that later acquired scoped evidence. The six open decisions are image decoders (G04a), site invalidation (G06a), export (G11a), upgrade (G13c), presence (G14a) and HTML conversion (G03a). No ticket was assigned to fill any of the 16 unassigned groups.

## Themes outside the package rows

Both gitlinks belong to `ghost`. Pinned Source `3755d8b` and Casper `a3f4914` match the recorded Git objects. Their external trees were not inventoried. The running reference supplies Source 1.7.7. The Worker ships a Liquid Source set and no bundled Casper. The six fixture packages above have different ownership. The core group also owns the channel templates, README and five archive fixtures. Their metadata identifies Casper 5.5.3, Source 1.0.2, valid Source 1.5.0, warnings 2.4.2 and invalid Casper 1.3.1. Synthetic ZIP acceptance cannot replace those cases.

[Source recognition](../../apps/worker/src/source/index.ts) checks whole reviewed sets. Independent inspection matched the ten historical digests to Git blobs from #17 through #32. This establishes file identity only. Generic uploads follow [a separate branch](../../apps/worker/src/posts/public.ts) with a query fixed to page one and no equivalent archive scope or last-page validation. Compare the six-post fixture in G05b. The [theme handler](../../apps/worker/src/themes/index.ts) also lacks repository install, download and deletion. X01 changes only template format.

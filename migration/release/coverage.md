# Release coverage by follow-up

**All 95 proposals remain open at [d9cfa0e](d9cfa0e.md).** The candidate includes the [previous review’s](fc4832d.md) listing and coverage checks. The application is unchanged. Compare each [Phase 8 acceptance test](../audit/follow-ups.md) with the [scenario evidence](../audit/evidence.md), [group decisions](../audit/groups.md) and [observed differences](../gaps.md). Run `node migration/audit/check.mjs --release` to verify that each proposal has one entry here. The command checks coverage IDs and the presence of notes. Reviewers assess the evidence.

The audit classified six regressions, 31 differences, six leads from source, two environment limits and 50 missing capabilities, checks or decisions. The decision table records fresh paired failures, including the additional Admin comparison for G01a. The entries below distinguish those observations from work that still lacks a comparison. The original proposals retain their dependencies and full test instructions.

## Publishing and identity

| ID | Evidence and remaining obligation |
| --- | --- |
| G01a | After each size attempt both APIs reject separate stale text and publication requests with 409 and retain the last saved revision. Only Ghost accepts 2,030,090 bytes. Require a successful Worker edit, a failed follow-up against that larger saved revision and evidence of rollback during partial writes. |
| G01b | Stale edits, contention and rollback have local tests. Reconcile null revisions, metadata conflicts, failed email inserts, telemetry and concurrent hosted writes. |
| G01c | Client filters cover selected queries. Exercise escaped strings through the builder and compare joins, ordering, error shapes and D1 limits. |
| G02a | Invites and role changes cover part of staff management. Reset, suspension, transfer, deletion and their effects on member sessions need comparisons. |
| G02b | Staff and integration token tests cover rotation and scope. Assignment, invitations, built-in roles, ownership, attribution and key management still differ or lack tests. |
| G02c | Login and draft recovery are separate scenarios. Verify in-place reauthentication during autosave, including cancellation and replay. |
| G02d | SQLite runs legacy Ghost sign-in. Optional Better Auth, identity mapping and SSO require separate fixtures. |
| G02e | Comment tests cover selected roles. Longer discussions, reports, vote detail, suspension expiry, notifications and bulk rollback remain. |
| G03a | Plain paragraphs round-trip. Rich HTML paste, entities and nested links still require a conversion decision. |
| G03b | Lexical cases leave Mobiledoc, older cards, wrappers and conversion across edits and email unproven. |
| G03c | Eleven card families remain individually unassigned in the manifest. Verify each through the editor, API, rendered site and email. |
| G03d | The paired H2 draft fails on the Worker. Keyboard insertion, anchors, lists, alignment and nested blocks also need coverage. |
| G03e | Existing divider and entitlement checks leave repeated dividers, nested cards, per-card audiences and email selection open. |
| G03f | Verify Markdown shortcuts, duplicate heading anchors, footnotes and old image versions after reopening. |
| G03g | Local upload coverage leaves Unsplash selection, attribution, replacement and failure recovery open. |
| G03h | Resolve differences in rejection, omission and escaping for unsupported markup, attribution, nesting and whitespace. |
| G04a | PNG uploads and sizes leave decoder choice, EXIF, SVG, MIME mismatches and unsupported codecs open. |
| G04b | Local animation encoding limits prevent a hosted Images comparison of GIF and WebP frames and fallback. |
| G04c | Compare late filename collisions, dot names, large bodies, ranges, thumbnails and orphan retention. Separate Ghost's leading-dot 404. |
| G04d | The [five runs per site](d9cfa0e.md#browser-verification) with verified selection reached the same mobile file-card height failure every time. Reconcile the 102px expectation, the 2.046875px difference between sites, automatic editing state and the different retained URLs after failed uploads. |
| G04e | Feature image cases leave remote selection, rich captions, legacy reads and feed markup open. |

## Themes, reader access and scheduling

| ID | Evidence and remaining obligation |
| --- | --- |
| G05a | Bundled Source has comparisons. Reconcile both gitlinks independently and provide a Casper comparison. |
| G05b | The uploaded theme repeats the first five articles. Verify bounded, filtered collections, archive totals and end-of-list status. |
| G05c | Switching two ZIPs covers activation. Repository install, assets, settings transfer, downloads, replacement, deletion and recovery need broader comparison. |
| G05d | Exercise the fixture directories and ZIPs for warnings, failure recovery, channel templates, member fields, localization and podcast routing. |
| G05e | Check translations, interpolation and fallback in themes, widgets and mail after switching locale. |
| G05f | Source captures leave cover and seed differences, long titles, alternate layouts, portraits, comments and paid related cards to reconcile. |
| G05g | External bundle restrictions limit Sodo and share comparisons. Serve equivalent assets locally before comparing ranking, keyboard behavior and sharing. |
| G05h | Saved menu order has coverage. Compare overflow, visibility, icons, keyboard behavior, URL schemes and large suggestion lists. |
| G05i | One limited posts query and a partial work. Compare broader helpers, settings, filters, pagination and access across themes. |
| G06a | Sequential reads from a second local Worker cover warm paths. Delay a fill across a change and verify distributed invalidation and concurrent updates. |
| G06b | Member and tier fixtures leave gifts, personalized API views and per-card grants open. |
| G06c | A published UUID retains preview access after withdrawal. Page, relation and report identifiers need separate reconciliation. |
| G06d | Compare inline shared edits, profile normalization, transliteration and mixed projected filters beyond current byline and tag tests. |
| G06e | Page exclusion and RSS checks leave subscriber and taxonomy feeds, aliases, fallback text and protected output open. |
| G06f | Extend comment revocation to long previews, hidden ancestors, disabled comments, vote removal and nested counts. |
| G07a | Due, rescheduled and canceled items have clock tests. Resolve callback timing, rotation, missed ticks, backlog and duplicate effects. |
| G07b | Compare daylight saving, delayed confirmation, mobile edits and sharing in non-UTC publications. |

## Delivery, subscriptions and reporting

| ID | Evidence and remaining obligation |
| --- | --- |
| G08a | The Worker snapshots at publication and Ghost prepares the audience in the job. Check late signups, suppressions, labels and larger segments. |
| G08b | Preview comparisons leave golden branded mail, malformed CSS, localization, plaintext and audience-specific rendering open. |
| G08c | A known refusal permits retry. Verify interrupted enqueue, lost receipts, MySQL relay, restart and retention without duplicate sends. |
| G08d | Controlled delivery and open events leave early failures, suppressions, raw detail and per-recipient diagnostics open. |
| G08e | Post events alone cannot demonstrate generic committed, rolled-back or replayed member and label jobs. |
| G08f | Compare scheduled and canceled editions, test sends, provider batches and interrupted retries across publication modes. |
| G08g | Resolve newsletter detail, sender verification, role controls and progress, failure and retry fields beyond current preview and delivery. |
| G08h | The synthetic sink leaves international addresses, display names, normalization, refusals and emitted headers to compare. |
| G09a | Resolve overlapping complimentary grants, legacy plans, expiry, price ties and provider changes. |
| G09b | Prelinked customers bypass provider connection, branding, tax, trial, checkout, abandonment and disconnection. |
| G09c | Single-item subscription fixtures leave unlinked checkout, delayed events, invoices, refunds and multi-item handling open. |
| G09d | Both 410 modes have tests. Exact-origin restrictions, redirects, nested edits and Admin controls need a compatibility decision. |
| G09e | Post publication events leave scheduled, rapid, non-post and relationship changes, pruning and rollback effects open. |
| G09f | Gift links and subscriptions require issuance, redemption, expiry, reminders and revocation checks. |
| G10a | Reporting outages give Ghost zeros and Worker Retry. Compare non-UTC boundaries, attribution, live and filtered views. |
| G10b | Extend totals to referral, subscription, growth, revenue and comment reports with per-role checks. |
| G10c | Preserve the SQLite combined-rate observation. Compare MySQL, scheduled analysis, segment rates, placement counts and long URLs. |
| G10d | In-memory events cannot settle provider ingestion, visitor assignment, pixel retrieval, recovery or external resource limits. |

## Operations and APIs

| ID | Evidence and remaining obligation |
| --- | --- |
| G11a | The site exporter has no settled replacement. Compare archive entries, permissions, interruption and retry. |
| G11b | Verify filtered member CSV, custom headers, escaping, order and partial export recovery. |
| G11c | Compare export status, backup, maintenance and media inlining. Separate import-only paths from these obligations. |
| G12a | Non-post HEAD, OPTIONS and cross-origin headers diverge. Extend to slug and ID forms, redirects, errors and cache policy. |
| G12b | Five keyed GETs return 404 instead of 200. Populated offers, resource bodies, paging and search exclusions remain open. |
| G12c | The [listing comparison](listings.mjs) found three refusals at limit 101, three ignored title sorts and two Admin responses with extra fields. Ordinary pagination and the Content pages title projection agreed. With 101 tagged rows per resource both pages agreed at a limit of 100. The Worker rejected all six requests at 101. Recheck after fixes and extend to includes, formats, status and relation filters, validation, unchanged data after rejected requests and other Admin schemas. |
| G12d | Individual post edits leave bulk operations, copy, uploads, suggestions, snippets and embed lookup unverified. |
| G12e | Compare route and redirect files, custom collections, feeds, precedence, validation and rollback. |
| G12f | Verify discovery documents, public assets, indexing notifications, canonical targets and private exclusions. |
| G12g | The Worker acknowledges the privacy update but omits the flag on reread. Compare access code regeneration, navigation, feeds and discussions separately. |
| G12h | Check missing and legacy paths across APIs, Admin, media and themes for typed errors, redirects and headers. |
| G12i | Compare role-filtered Admin search, member feedback, result links and sentiment totals. |
| G13a | The Worker starts empty. Optional setup values, validation, welcome mail, repeated setup and onboarding still need reconciliation. |
| G13b | Both local stores restart and retain separate titles, drafts and PNGs in both directions. Only the first publishes an article. Extend to themes, members, queues, telemetry, missing bindings, older schemas, MySQL startup and isolated hosted deployments. |
| G13c | Settle the upgrade adapter, job status and outage recovery with a simulated host. |
| G13d | Verify seat, upload, newsletter and integration limits at and beyond quota, including absence of side effects. |
| G14a | Revision collisions leave advisory presence, lease expiry, takeover and the store decision open. |

## Admin, member experience and remaining packages

| ID | Evidence and remaining obligation |
| --- | --- |
| G15a | Current navigation includes Analytics, Members and Comments. Compare onboarding, dashboard, denied links, history and focus. |
| G15b | Compare combined filters, saved views, paging, profile controls, notification settings and validation feedback. |
| G15c | Autosave tests leave background restoration, earlier versions, deletion during edits and refused recovery open. |
| G15d | Extend discussion tests to formatting, reports, suspension, moderation, prompts and accessible mobile controls. |
| G15e | Compare send defaults, labels, test sends, share actions, summary and placement of retry controls. |
| G15f | Resolve analytics navigation, charts, unavailable states, growth and sharing, including screen reader behavior. |
| G15g | Compare editor and tag settings, dialogs, mobile focus, macOS shortcuts and the agreed UI components. |
| G16a | Verify email changes, codes, account sessions, integrity, suppression and staff independence across failures. |
| G16b | Resolve ambiguous opt-ins, saved defaults, account switching and signed unsubscribe behavior. |
| G16c | Extend member management to labels, filters, events, links, session revocation, uploads and bulk operations. |
| G16d | Compare tier preview, eligibility, temporary grants, trials, benefit controls and revocation with each provider state. |
| G16e | Billing is read-only in the current account view. Compare retention, plan changes, payment details, receipts, cancellation and resumption. |
| G16f | Compare custom field definition, validation, namespacing and saved values across Admin, Portal and API clients. |
| G17a | Exercise ActivityPub setup, preferences, feed, reply and missing-account states locally. |
| G17b | The optional apps router lacks mapped handlers. Verify SDK setup, consent, scopes and lifecycle with a fixture app. |
| G17c | Check the toolbar, announcement bar and embedded signup separately for visibility, dismissal, labels and attribution. |
| G17d | Verify automation enrollment, preview, delivery, retries, analytics and disabled behavior with a controlled sender. |
| G17e | Compare mentions, recommendations, Slack and Featurebase with local substitutes, including notification and attribution effects. |
| G18a | Review template and tooling retirements, startup and the golden email before accepting the five rationales. |
| G18b | Passing workspace checks leave negative diagnostics, root patches, caret, focus and cancellation to verify. |
| G18c | Mutation and restored runs prove selected comparisons detect changes. Classify remaining upstream suites and check builder overrides and discovery. |
| G18d | The standalone Worker build leaves separate widget packaging, globals, asset paths, CI and custom theme loading open. |

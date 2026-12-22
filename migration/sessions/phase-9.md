# Phase 9 · Release readiness

2026-12-22 · **blocked** · [#45 open](https://github.com/lukonik/ghostflare/issues/45#issuecomment-7955132601) · [review commit on main](https://github.com/lukonik/ghostflare/commit/f7c28a95f53919e9d725fdfb6b27320b540f117e)

**No-go for [d9cfa0e](https://github.com/lukonik/ghostflare/commit/d9cfa0e16e5bcd9a74c9987e3ee543ce835d4179).** The [candidate report](../release/d9cfa0e.md) includes [reproduction steps](../release/d9cfa0e.md#reproduce), failures and retries. Only tests and evidence changed. No new exception, deployment, tag or release.

## Results for d9cfa0e

- **Pagination.** With 101 tagged posts and 101 tagged pages, both targets returned 100 rows then one at limit 100 for Admin posts, Admin pages and Content pages. At 101 Ghost capped the limit and served both pages. The Worker returned six 400s. The smaller G12c check reproduced eight mismatches in 18 requests. Review prompted distinct titles for posts and pages. The altered boundary check caught a duplicate title on page two.
- **Other blockers.** Privacy still disappeared on reread. The Worker rejected an extended heading and the 2,030,090-byte edit, repeated page one on uploaded archives, differed on cross-origin methods and headers and lacked five keyed reads. Both targets rejected stale edits and publications with 409. All four probes caught altered controls and reproduced the original results after restoration.
- **Installation and access.** A standalone export built offline without the upstream checkout. With Docker unreachable from its shell, two local Workers kept their own drafts, settings and uploads after restart. Both targets passed the rehearsal on retry, caught both altered listings and passed after restoration. Both caught altered protected HTML and withdrawn titles, then passed the restored checks. Second-reader comparisons passed locally. Distributed invalidation and hosted isolation remain unverified.
- **Browser checks.** Ghost recorded 65 passes, ten failures and six Worker-only skips. The Worker recorded 77 passes and three failures, excluding Ghost storage. Seven Ghost failures passed on retry with the same assertions. Polling reopened URLs and verifying keyboard selection resolved the navigation, focus and caption checks. Across attempts, 73 of 74 shared cases passed on both targets. Ghost storage and all six Worker-only cases passed.
- **G04d.** After repeated editing failures, specialist review led to checking the picker, edit mode and caret before entering content. All five final runs on each target failed only at the 390px file-card height. Ghost measured 117.46875px and the Worker 115.421875px against 102px. Keep the baseline failure and the 2.046875px difference open. Both altered thumbnail controls failed as intended.
- **Workspace.** Pinned Ghost 6.85.0, smoke, frozen install, build, typecheck, lint, formatting, inventory, manifest, 17 verification tests and the release index passed. Vite warned about large chunks. The default unit run stopped after database failures under load. All 137 database and 37 Worker tests passed with one test worker.
- **Review.** Independent auditors matched 88 criteria across #1–44, 39 work commits and 122 file references. The [95 proposals](../release/coverage.md) remain open. X01 covers only LiquidJS input. Visual review of 26 pairs found differences in Admin controls, discussion placement, Portal feedback and analytics. Independent pixel checks confirmed the ferry image in all eight public and member post captures.

The active client exposed all 14 named roles with the ADR 0014 models and efforts. The separate CLI prompt inspection showed no named definitions. Two auditors, a test writer, a complex migrator, an architect, a reviewer and a visual reviewer used the active client's roles. No fallback was needed. The fetched work commit matched main. The sole prerequisite [#44](https://github.com/lukonik/ghostflare/issues/44) was completed. One new comment on #45 was verified.

## Resume

Return to [`@prompts/phase-9.md`](../../prompts/phase-9.md) for [#45](https://github.com/lukonik/ghostflare/issues/45). Reconcile main and the tracker first. Scope fixes separately and repeat the comparisons on the next candidate. Keep the mobile measurement and both pagination limits in the recheck.

## Previous review · 22 December · fc4832d

2026-12-22 · **blocked** · [#45 open](https://github.com/lukonik/ghostflare/issues/45#issuecomment-7940222786) · [review commit on main](https://github.com/lukonik/ghostflare/commit/7e5b9d0980a458cfd0d839da7ec5ec1219464c07)

**No-go for [fc4832d](https://github.com/lukonik/ghostflare/commit/fc4832d1cfed880b3e6bdab8fc03686be29b3725).** See the [candidate report](../release/fc4832d.md) and [reproduction steps](../release/fc4832d.md#reproduce). The application is unchanged. This review added a listing comparison and a coverage check. No new exception, deployment, tag or release.

### Results for fc4832d

- **G12c.** The [paired listings](../release/listings.mjs) reproduced eight mismatches out of 18 requests. Admin posts, Admin pages and Content pages refused limit 101 and ignored title order. Both Admin listings returned extra fields. The nine ordinary pagination controls and Content pages title projection matched. The changed cap failed at the intended check. The normal runs agreed.
- **Other blockers.** All 24 audit observations repeated. The privacy flag was absent after a successful update, an extended heading failed to save, the uploaded theme repeated page one, five reads were missing and browser methods and headers differed. Only Ghost saved the 2,030,090-byte edit. The Worker returned 422 and retained the smaller draft. Both rejected four stale requests. Corrected runs with an explicit `--changed` flag detected the altered protocol and draft results.
- **Self-hosting and access.** A standalone export passed offline install, build and the Worker rehearsal with Docker unavailable to that process. Both sites restarted on each target with separate drafts, settings and PNGs. Both directions of mixed listings and the altered restricted and withdrawn content failed as intended. Restored checks and second-reader comparisons passed.
- **Suites.** Ghost ran 66 files with 74 passes, one video placeholder timeout and six Worker-only skips. The unchanged media-card retry passed. Keep G04d open. The Worker passed all 80 cases across 65 files on the first run. All 74 shared cases passed across attempts. A Worker preview unit test timed out. The full unchanged rerun passed all 174 unit tests.
- **Checks.** Ghost 6.85.0 at `a52d8d3` passed pin and smoke checks. Frozen install, build, typecheck, lint, formatting, inventory and manifest checks, all 17 inventory and manifest tests, audit and release indexes and staged checks passed. Vite warned about large chunks. The manifest covers 10,202 paths and no group is complete. Six classifications, five proposed retirements and [95 follow-ups](../release/coverage.md) remain open. X01 covers only LiquidJS input.
- **Review.** Independent audits checked 88 previous criteria, 39 work commits and every proposal. The visual reviewer compared 18 fresh pairs and recorded missing Admin controls, discussion placement, Portal state and reporting differences. Code review prompted a whitespace fix for duplicate rows and a separate shell for the Docker override. Five altered coverage copies failed as intended.

All 14 definitions matched ADR 0014. Named role selection was unavailable. Two auditors, a test writer, a visual reviewer and a reviewer used fresh contexts with the designated instructions, models and efforts. The CLI was signed out and direct push was denied. The verified GitHub owner connection checked the completed prerequisite #44, published against the expected parent and added one verified comment on #45. The fetched tree matched all seven staged files.

### Resume

Return to [`@prompts/phase-9.md`](../../prompts/phase-9.md) for [#45](https://github.com/lukonik/ghostflare/issues/45). Check main, the tracker and this decision before repeating comparisons. Assign explicit scope and a phase to implementation work. Reassess all blockers on the next candidate.

## Previous review · 22 December · 1744369

2026-12-22 · **blocked** · [#45 open](https://github.com/lukonik/ghostflare/issues/45#issuecomment-7939357151) · [review commit on main](https://github.com/lukonik/ghostflare/commit/f839da8f40b5fc570bc214b98e4f84bc30bcc1b6)

**No-go for [1744369](https://github.com/lukonik/ghostflare/commit/1744369b13850fd47185cb5c9b22af9e35df1ad0).** The [candidate report](../release/1744369.md) records the comparisons, [reproduction steps](../release/1744369.md#reproduce) and limits. The application and original suite matched the previous candidate. Only tests and evidence changed in this review. No deployment, tag, release or new exception.

### Results on 22 December

- **Blockers.** Two runs agreed on all 24 audit observations. The privacy setting was missing on reread, an extended heading failed to save, uploaded archives repeated page one, five keyed reads were missing, browser methods and headers differed and three listings refused a limit of 101. The Worker rejected a 2,030,090-byte edit with 422 while Ghost saved it. These seven differences and all [95 outstanding proposals](../release/coverage.md) remain open. X01 covers LiquidJS input alone.
- **Installation.** The offline Worker build and rehearsal passed without a Ghost checkout and with Docker unreachable. The extended comparison restarted both stores on each target and verified separate titles, drafts and PNGs in both directions. Both altered listings failed at their intended checks. Restored runs passed. Upgrades, other resources and hosted isolation remain open.
- **Draft checks.** Independent review prompted separate stale text and publication requests after each size attempt. Each API rejected all four with 409 and retained the last successful draft. A changed copy failed the Lexical check. The two original and two extended normal comparisons failed at the larger edit. Only Ghost reached that saved state. Partial-write rollback remains unverified.
- **Shared suite.** Ghost ran 66 files with 74 passes, one failure and six Worker-only skips. The Worker ran 65 files with 79 passes and one failure. Chrome lost a sign-in response body on Ghost. The Worker timed out waiting for the video placeholder. Both passed on unchanged individual retries. All 74 shared cases passed across attempts. G04d remains open. Both targets caught altered protected and withdrawn content and passed after restoration.
- **Workspace.** Ghost 6.85.0 at `a52d8d3` passed checkout and smoke checks. Frozen install, build, typecheck, lint, formatting after a table correction, 174 unit tests, inventory and manifest regeneration and verification, 17 inventory and manifest tests, audit index and staged checks passed. Vite warned about large chunks.
- **Review.** Independent auditors matched the 88 criteria for #1–44, 39 work commits and all proposals. The 10,202 paths are accounted for. No group is complete. Six classifications and five proposed retirements need decisions. A visual reviewer checked 18 fresh pairs and documented missing controls, discussion placement, analytics and differing interaction states. The code reviewer found no remaining blocker in the verification changes.

All 14 role definitions matched ADR 0014. Named selection was unavailable. Two auditors, a test writer, a visual reviewer and an independent reviewer used fresh contexts with the specified models, efforts and instructions. The GitHub CLI was signed out and direct push access was denied. The verified owner connector checked native dependencies, published against the expected parent and added one comment for this candidate. The fetched tree matched the eight reviewed files. #44 was the only prerequisite for #45 and is completed.

### Previous resume instructions

Use [`@prompts/phase-9.md`](../../prompts/phase-9.md) for [#45](https://github.com/lukonik/ghostflare/issues/45). Reconcile this review with main and the tracker. Give follow-up implementation explicit scope and a phase assignment before changing the application. Reassess the blockers and required evidence on the next candidate.

## Previous review · 21 December

2026-12-21 · **blocked** · [#45 open](https://github.com/lukonik/ghostflare/issues/45#issuecomment-7923599995) · [review commit on main](https://github.com/lukonik/ghostflare/commit/a6024138c50de726a58e4e6e5c36be0935a7e2e1)

**No-go for [`4b3891a`](https://github.com/lukonik/ghostflare/commit/4b3891a301479328a3ad162fa727fb0509965696).** The [release review](../release/README.md) records the exact candidate and [reproduction steps](../release/README.md#reproduce). No application change, new exception, deployment, tag or release was made.

### Blockers

- **G12g, G03d and G05b.** The Worker reported 200 for a privacy update but omitted the enabled flag on reread. Ghost accepted an extended heading draft that the Worker refused with 422. The uploaded Liquid theme repeated page one on a tag, second pages and page 999.
- **G12a–c.** Browser methods and headers differ outside posts. Five keyed reads returned 404 instead of 200. Three listings refused `limit=101`.
- **G01a.** Two runs of the new [paired Admin comparison](../release/large-post.mjs) failed at the same larger edit. Ghost saved and reopened 2,030,090 combined bytes. The Worker returned 422 and preserved the prior 1,995,090-byte draft. Both rejected stale publication with 409.
- **Required work.** All [95 proposals](../release/coverage.md) under G01–G18 remain open. Mail is limited to isolated receivers. Distributed cache invalidation, delivery recovery, billing, additional editor and API behavior, hosted installation and other missing evidence need review. X01 permits the LiquidJS format change alone.

### Evidence

The clean starting tree matched origin/main. All 44 previous issues were completed, their 39 distinct work commits were present on main and in the handoffs, and #44 was the sole native blocker of #45. Independent audits checked all 88 prior criteria and reconciled the proposal list. Ghost 6.85.0 at `a52d8d3` passed checkout and reference smoke checks.

- Independent installation, publishing, the first site's restart and one-way isolation passed on both targets. A clean export without Ghost passed offline dependency installation, build and the Worker rehearsal with Docker unavailable to the test. A copied draft in the other site's listing failed the intended assertion and the restored run passed.
- Ghost ran all 66 files in four groups. There were 72 passes, three failures and six Worker-only skips. A port conflict, a profile field timeout and a missing card list after reload cleared on unchanged individual retries. The Worker ran 65 files with 79 passes and one Image menu timeout. That file passed on retry. All 74 shared cases have passing evidence across attempts. Ghost-only storage and six Worker-only cases also passed. G04d remains open.
- Both targets detected altered restricted and withdrawn content and passed restored comparisons. The 24 audit observations agreed across normal runs around the expected changed-control failure. A passing suite still includes known differences.
- Frozen install, build, typecheck, lint, formatting and 174 isolated unit tests passed. Prior loaded runs timed out in the key and preview tests. Vite warned about large chunks. Inventory, manifest regeneration and verification, 17 tests, the audit index and staged checks passed. All 10,202 paths are accounted for. None of the 69 groups is complete and six decisions are pending.
- The visual reviewer compared 18 fresh pairs. Protected image and paragraph visibility agreed, while Admin, discussion, newsletter, reporting and Portal differences remain. Independent review narrowed the heading claim to the checked node types and tags and clarified the outstanding rollback cases. No blocking finding remained in the report.

All 14 role definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Named selection was unavailable. Two auditors, a visual reviewer and a reviewer used fresh contexts with the prescribed instructions, models and efforts. The GitHub CLI was signed out and a direct push dry run was denied. The verified owner connector checked the dependency and published against the expected parent. The fetched tree matched the five staged files. GitHub confirmed one evidence comment on the still-open issue.

### Previous resume instructions

Use [`@prompts/phase-9.md`](../../prompts/phase-9.md) for the next candidate. Scope and assign follow-up work explicitly before implementation. Recheck main and #45, address the blockers above and reassess all remaining evidence before changing the verdict. Preserve this decision and its failed attempts in the next review.

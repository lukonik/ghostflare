# Release review · 22 December 2026

**No-go for [d9cfa0e16e5bcd9a74c9987e3ee543ce835d4179](https://github.com/lukonik/ghostflare/commit/d9cfa0e16e5bcd9a74c9987e3ee543ce835d4179).** Keep [#45](https://github.com/lukonik/ghostflare/issues/45) open. The [changes since fc4832d](https://github.com/lukonik/ghostflare/compare/fc4832d...d9cfa0e) added a listing comparison and coverage checks. The application, workspace dependencies and shared scenarios are unchanged.

## What changed in this review

The [previous comparison](fc4832d.md) used two rows. An API could report a cap of 100 and still return too many rows or omit an article on page two. The [extended comparison](listings.mjs) publishes 101 tagged posts and 101 tagged pages on each disposable site. It requests both pages at limits 100 and 101 through Admin posts, Admin pages and Content pages. It checks the complete set of titles, row order, counts, reported limits and navigation metadata.

At `limit=100`, all six requests matched. Both Admin lists returned titles numbered 101–002, then 001. Content pages returned 001–100, then 101. Every tagged title occurred exactly once across its two pages. With `limit=101`, Ghost served those same pages with a reported limit of 100. The Worker returned 400 and `BadRequestError` for all six requests. The two resource types have distinct title prefixes so that returning posts in place of pages fails the comparison.

The two-row run reproduced [eight mismatches in 18 requests](fc4832d.md#listing-results). Alongside the three refusals at 101, all three routes ignored title order. Both Admin listings included more fields than the requested title. Content pages returned only the title. The nine ordinary pagination controls passed.

## Reproduced differences

The [audit probe](../audit/content.mjs) reproduced the following differences against [Ghost 6.85.0](https://github.com/TryGhost/Ghost/tree/a52d8d396e3f39618fc704244f0bf5e925f25dd5) with SQLite and Source 1.7.7. Its exit code checks the posts protocol control. The other observations require comparison.

| Action | Ghost | Worker |
| --- | --- | --- |
| G12g · Enable privacy and read the setting back | 200, then enabled | 200, then no flag |
| G03d · Submit a paragraph followed by a separate extended H2 draft | Both returned 201 and retained the expected node types and opening tags | 201 for the paragraph, 422 for the heading |
| G05b · Revisit archives with an uploaded five-post theme | Article 1 on the second home and author pages, 5/3/1 on North, 404 on page 999 | 200 and the first page of articles 6–2 on every route |
| G12a · Cross-origin GET, HEAD and OPTIONS for pages, authors, tags, settings and tiers | 200, 200, 204 with wildcard origin | 200, 405, 405 without that header |
| G12b · Keyed GET for newsletters, recommendations and three search indexes | Five 200s | Five 404s |
| G12c · Request 101 rows on Admin posts, Admin pages and Content pages | Three 200s | Three 400s |

The privacy observation covers the saved setting. Private navigation and discussion still require tests. The posts protocol and the first archive page agreed. An absent offer returned 404 on both systems, which leaves a valid offer untested.

**G01a · [Large drafts](large-post.mjs).** Both targets saved and reopened 1,995,090 combined Lexical and HTML bytes. Ghost accepted the 2,030,090-byte edit. The Worker returned 422 and kept the earlier draft. After each size attempt, both targets rejected a stale text edit and a separate stale publication with 409. The last successful revision survived all four requests on each target. This does not test rollback after a partial write.

## Candidate checks

**Self-hosting.** A clean export without the Ghost checkout passed offline frozen installation and build. With Docker unreachable from that shell, the [two-site rehearsal](../../packages/parity/test/installation.test.ts) published through Admin and reopened independent settings, private drafts and PNGs after both local Workers restarted. Each site rejected the other draft ID and upload. Only the first served the published article. Both altered listing directions failed at their intended assertions and the restored check passed. Two normal attempts and the first reverse control exceeded 180 seconds under load before the unchanged retries.

Ghost passed the same two-site rehearsal on retry after an initial 180-second timeout. Its two altered listing controls failed in the intended directions and the restored rehearsal passed. Neither target established hosted isolation.

**Workspace.** The checkout and tag agreed with the pin. The first smoke attempt preceded the end of the image pull and could not connect. Once healthy, Admin, the seeded article and its Content API result passed. Frozen install, build, typecheck, lint and formatting passed. Vite warned about large chunks. The default unit run was interrupted after repeated database failures under load. With one test worker, 137 database and 37 Worker tests passed. Inventory and manifest verification, 17 tests and the audit and release indexes passed.

An extra lint run on the temporary export included installed dependencies because the export lacked `.gitignore`. Adding the candidate’s ignore file restored the same scope as the checkout. Lint, formatting and the parity typecheck then passed in the export.

**Comparison controls.** The four probes reproduced the same summaries on fresh sites after the altered runs. The [boundary check](listings.mjs) caught a duplicated title on page two. Independent review identified identical post and page titles as a blind spot in the first fixture design. The reviewed revision used distinct titles before the comparisons ran.

## Browser verification

**Ghost suite.** Two initial groups stopped early. The Content client, webhook and integration token scenarios reached the default 90-second timeout. A subsequent token case encountered a busy port before the old fixture was removed. A serial rerun with a 240-second default allowance covered all 66 files in two batches. Across the 81 cases, 65 passed, ten failed and six applied only to the Worker. The Content client, both token cases, all three webhook cases and Ghost-only storage passed in this run.

- The installation timeout cleared on retry. The newsletter confirmation did not show the expected two subscribers, the scheduling request lost its socket and the profile poll timed out. All three passed on separate unchanged retries.
- The image workflow timed out waiting for the setup form. The restricted case timed out submitting setup. Chrome lost the sign-in response body on navigation. All three passed on individual or paired retries with the same browser assertions. The other three failures were navigation URLs, keyboard focus and the video placeholder, detailed below.

**Original Worker suite.** The 65 files ran in three serial batches, with 77 passes and three failures in 80 cases. The [keyboard check](../../packages/parity/test/admin-editor.test.ts) missed focus in the editor body. The [caption check](../../packages/parity/test/rich-cards.test.ts) selected “Terminal for the harbor” instead of “Terminal example for the harbor” twice. The [media check](../../packages/parity/test/media-cards.test.ts) first failed a card height check and then timed out looking for the video placeholder. Ghost also timed out on the video placeholder. Ghost passed the original caption scenario.

**Across attempts.** Across retries and revised browser checks, 73 of 74 shared cases passed on both targets. Neither original suite passed in full. Ghost-only storage and six Worker-only checks also passed. The remaining shared failure is the mobile file card. These counts include tests that intentionally record different outcomes, such as the provider outage UI. The standalone API probes above are additional checks.

**Access and cache.** Both targets detected altered anonymous HTML and a withdrawn title added to a copy of the listing. The four restored comparisons passed, including the Ghost restricted case that initially timed out. Checks exercised both viewer orders, public pages and keyed API reads. The [second-reader check](../../packages/parity/test/cache.test.ts) confirmed that the old body disappeared after restriction and withdrawal. The Worker used another local reader and checked cache hits. Ghost used repeated reads. This does not establish distributed invalidation or simultaneous update behavior.

**Navigation.** On Ghost the API returned both saved menus in order. The reopened secondary menu twice showed labels but empty URL fields when read immediately. Polling for the expected absolute URLs passed on both systems with the [same expectations](../../packages/parity/test/settings.test.ts). The Worker had passed the original check.

**Keyboard input.** In this macOS Chrome environment, End can scroll instead of moving the insertion point. The revised checks use the platform’s editing shortcuts and confirm the caret is at the end before editing or moving focus. On both targets the checks detected the altered copies of the publication status and caption. Both passed the revised Admin and rich-card scenarios after restoration in a separate export. The original Admin focus check also failed on Ghost. The same text, formatting, saved document and focus assertions apply. These runs establish the requested edit with the verified selection. They do not establish identical keyboard handling on other platforms.

**G04d · Media.** Five paired attempts after correcting the insertion shortcut and checking the marker paragraphs produced five editing timeouts. Four lacked the file description field. One Ghost audio title was read-only. The other five attempts failed at the 390px file-card height, twice on Ghost and three times on the Worker. In an earlier trial Ghost found no cards immediately after reload, despite the saved document check passing. The Worker stopped at the read-only audio title. The revised test waits for the original body to reappear before checking reopened cards. Four further attempts per side to capture the mobile state stopped at the editing fields. These results do not establish the cause of the lost editing state.

Waiting for the picker and verifying edit mode exposed a separate selection problem. One of five Ghost runs split the opening sentence after “The morning ferr” and appended its tail to the video placeholder. Four Ghost runs and all five Worker runs reached the height check. Both altered thumbnail controls failed at the correct assertion.

The final [media driver](../../packages/parity/test/media-cards.test.ts) also waits for a collapsed caret at the end of the paragraph before each Enter. It checks the chosen input, enters editing when needed, verifies edit mode and saves screenshots before measuring. Numeric size failures still fail the test and allow later assertions to run.

| Result at 390px | Ghost | Worker |
| --- | --- | --- |
| File-card height in five fresh runs per site | 117.46875px every time | 115.421875px every time |
| Absolute difference from the existing 102px expectation | 15.46875px | 13.421875px |
| Runs passing the strict less-than-2px check | 0 of 5 | 0 of 5 |

All ten runs failed only at this assertion. They completed the checks for card width, audio height, video bounds, download contents and playback. Separate altered runs detected the missing thumbnail on both targets. The measured difference between sites was 2.046875px. Keep both the baseline failure and the difference open. The result does not establish a font cause, automatic focus after uploads or equivalent recovery after a failed upload.

### Independent visual review

The reviewer matched these 26 pairs by fixture, viewport and viewer in ignored `packages/parity/test-results/`. The first three rows came from the separate export with the test changes. Each stem has `ghost-` and `worker-` captures.

| Stems | Result |
| --- | --- |
| `media-cards/{admin,source}-{1280,390}` | Both mobile Admin views truncated the description. Save indicators differed. Public file cards differed in height on mobile. |
| `rich-cards/source-{1280,390}` | Both these and the media views showed discussion on the Worker where Ghost showed none. This moved later content down. |
| `admin-editor/{settings-1280,preview-390}` | The Worker lacked URL, publication date, excerpt, feature and history controls. Mobile preview text was similar, with different toolbar controls. |
| `pilot/{public-home,public-post,denied-post,member-post}-{1280,390}` | Both denied views withheld text and image. Public and member views included both. The Worker displayed discussion below the post. |
| `source/{home,post}-{1280,390}` | Both homepages lacked a working cover. Post views differed in discussion placement. |
| `tier-access/{anonymous-paid-1280,granted-tiers-390}` | The anonymous gate and visible preview agreed. The granted mobile view also differed in discussion placement. |
| `member-portal/{account-1280,choices-390}` | Switch states agreed. Ghost showed a toast over the heading and the Worker showed inline confirmation. Different underlying pages limit comparison of the backdrops. |
| `publication-analytics/{overview,provider-failure}` | The Worker lacked the members graph and Growth tab. On failure Ghost showed zeros and an empty chart, while the Worker offered a retry. |

An initial preview appeared to omit the Worker illustration. A fresh Worker run passed and produced byte-identical public and member post PNGs. Decoding the saved screenshots resolved the discrepancy. The reviewer independently confirmed that all eight public and member image regions matched [ferry.png](../../packages/parity/ferry.png) pixel for pixel. Compare 288 × 112 pixels starting at (496, 414) on desktop and (51, 360) on mobile, the coordinates in [image-views.ts](../../packages/parity/image-views.ts).

These images cannot establish identical discussion configuration, keyboard behavior or raw response contents.

## Evidence and scope

Independent review matched all 88 criteria from [#1–44](https://github.com/lukonik/ghostflare/issues?q=is%3Aissue+is%3Aclosed) with 44 evidence comments, 39 distinct work commits on main and the [handoffs](../sessions/). All 122 file references in the comments resolved at the cited revisions. All 44 issues closed as completed. The original checkboxes remain empty. The sole native prerequisite for #45, [#44](https://github.com/lukonik/ghostflare/issues/44), records an audit with unresolved findings.

All [95 proposals](coverage.md) still have outstanding requirements. The [index](../audit/evidence.md) links 37 scenarios to all 66 comparison files, including later client, reporting, webhook and installation checks. The [manifest](../manifest.json) accounts for 10,202 paths in 69 groups. Of these, 28 are in progress and 41 are planned. Six classifications and five proposed retirements await decisions. Of 359 tracked operations, 17 lack issue assignments. The [route census](../audit/README.md#api-coverage) found no candidate handler for 201 of 329 selected method and path pairs. That count measures source coverage.

[X01](../gaps.md#x01) approves LiquidJS template input only. Distributed cache invalidation during concurrent writes, delivery recovery after lost receipts, provider mail, checkout and multi-plan billing, further editor and API support, upgrades and hosted isolation remain open. No new deviation was approved. No live mail, payment, deployment, tag or release was attempted.

## Reproduce

Use a clean checkout of the candidate with Node 24.22.1, pnpm 11.25.0, installed Chrome and Docker Compose 5.5.0. Start with `PARITY_TARGET` and `PARITY_WORKER` unset. Follow the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md) instructions. Use the [comparison fixtures](../../packages/parity/README.md) with loopback services and synthetic data.

1. Verify the pinned checkout, start the reference and run its smoke test. Run the [workspace checks](../../docs/workspace.md) from the repository root. Verify the [inventory](../inventory/README.md), [manifest and tests](../manifest/README.md) and run `node migration/audit/check.mjs --release`.
2. Follow the [standalone export procedure](fc4832d.md#reproduce) with `git archive` at this candidate. In a separate shell with `DOCKER_HOST=tcp://127.0.0.1:1`, confirm `docker info` fails. Use a populated store, `pnpm install --offline --frozen-lockfile`, `pnpm build` and the [Worker rehearsal with both changed modes](../../packages/parity/README.md#compare-independent-installations). Restore normal mode.
3. In the original shell, use this review’s [listings.mjs](listings.mjs) at the same path in the candidate. Leave ports 2594, 2596 and 2598 free. Run each command below, repeat it with `--changed` appended, then repeat it unchanged.

```sh
node migration/audit/content.mjs
node migration/release/listings.mjs --boundary
node migration/release/large-post.mjs
node migration/release/listings.mjs
```

The four changed copies must fail at `Keyed post protocol differs`, `Ghost boundary title coverage admin posts limit=101`, `Reopened Lexical differs` and `Ghost cap admin posts limit=101`, respectively. The boundary control replaces the second page’s only title with one already on the first page. Normal runs exit 0 for the audit controls and 1 for the three comparisons at the differences above.

### Shared checks and retries

Run the following in the original checkout **before** applying this review’s browser changes. Use installed Chrome through Playwright. Leave the loopback ports in the fixture guide free. Run each target serially. On this host a Ghost comparison including setup took 90.94 seconds on retry. The command below increases Vitest’s default allowance for the whole case. It does not change Playwright assertions or the explicit 180-second installation limit.

```sh
pnpm parity --testTimeout=240000 --reporter=verbose
PARITY_WORKER=1 pnpm parity --exclude test/storage.test.ts --reporter=verbose
pnpm --filter @ghostflare/database test --maxWorkers=1
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1
```

Repeat individual files with `pnpm parity test/NAME.test.ts --reporter=verbose` on the applicable target. The Ghost image and sign-in retries used `--testTimeout=240000`. For access controls run `pnpm parity test/restricted.test.ts test/withdrawal.test.ts --mode changed --testTimeout=240000 --reporter=verbose` on Ghost. Set `PARITY_WORKER=1` and omit the timeout override on the Worker. Require the protected HTML and withdrawn listing failures, then repeat without `--mode changed`.

In a second copy of the built candidate, copy this review’s `packages/parity/browser.ts` and the four files below from `packages/parity/test/`. Include `.gitignore` and `reference/` for the workspace checks and Ghost fixtures. Run on Ghost, then with `PARITY_WORKER=1`. Use fresh local sites on every attempt.

```sh
pnpm parity test/admin-editor.test.ts test/rich-cards.test.ts --mode changed --testTimeout=240000 --reporter=verbose
pnpm parity test/admin-editor.test.ts test/rich-cards.test.ts --testTimeout=240000 --reporter=verbose
pnpm parity test/settings.test.ts --reporter=verbose
pnpm parity test/media-cards.test.ts --mode changed --testTimeout=240000 --reporter=verbose
for run in 1 2 3 4 5; do
  pnpm parity test/media-cards.test.ts --testTimeout=240000 --reporter=verbose
done
```

Keep the failed runs. The changed editor comparisons must catch the altered status and caption. The changed media comparison must catch missing thumbnail markup. Check both actual heights and any other failures in the five normal runs. Rerun the [release index](../audit/check.mjs) on the review tree. Recheck [#45](https://github.com/lukonik/ghostflare/issues/45) with [`@prompts/phase-9.md`](../../prompts/phase-9.md) after scoped work addresses the blockers.

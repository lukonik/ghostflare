# Phase 6 · Publishing pilot review

2026-12-20 · **complete** · [#17 closed as completed](https://github.com/lukonik/ghostflare/issues/17#issuecomment-7882699699) · [work on main](https://github.com/lukonik/ghostflare/commit/d4ee1c04a82d0536efcf932595d21348e9d35866)

**Proceed to one Phase 7 batch.** The six [pilot scenarios](../../docs/specs/ghostflare-migration.md#publishing-pilot) passed for the owner, anonymous reader and same-email free member. Independent review cleared the fixes after reruns. This decision covers the publishing workflow. The [manifest](../manifest.json) still has zero complete package groups and seven open classification decisions. The differences below remain open for broader parity.

## Comparison

Preflight matched #1–16, their completion reasons, evidence and handoffs through [Phase 5](phase-5.md) at `996bb5f`. Native blockers #12, #15 and #16 were completed. The read-only reference matched Ghost v6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. Tests used disposable SQLite and workerd publications, Source 1.7.7, local Chrome, synthetic accounts and isolated mail. Only the disposable Ghost lost the seeded article.

The [integrated scenario](../../packages/parity/README.md#review-the-image-post) keeps one post ID within each publication. Both targets received the same paragraph, title revision, additional sentence and [288 × 112 PNG](../../packages/parity/ferry.png). Each used its own origin, keys, sessions and timestamps. The other comparisons isolate individual failures.

| Scenario                                                      | Expected from Ghost and observed on both sides                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Staff and member](../../packages/parity/test/member.test.ts) | Owner setup and session 201, draft creation 201. Wrong password 422, new device challenge 403 and verified session 200. Same-email member alone got 403 for identity, draft creation, read, edit, publish, withdraw, image and theme upload and activation. Staff readback and the original upload name confirmed no changes. Member logout preserved staff access.                                                                                       |
| [Draft and media](../../packages/parity/test/image.test.ts)   | Corrupt upload 415, continued editing, retry 201 at a distinct URL. Reopen and paragraph edit preserved the image card. Free preview decoded the image. Fresh reads matched all 1,622 bytes. Lists excluded the draft and direct page and keyed slug returned 404.                                                                                                                                                                                        |
| [Theme activation](../../packages/parity/theme-helpers.ts)    | Activate Sunrise on the image article, verify the new heading, restore Source and decode the original image. The separate theme test rejected an invalid replacement with 422 and kept the prior theme. Anonymous reactivation returned 403. The Worker also activated the reviewed Liquid templates through Admin without redeployment.                                                                                                                  |
| [Public post](../../packages/parity/publication.ts)           | Browser publish PUT 200 and wildcard invalidation. Listing, article, keyed browse and slug 200. Canonical, title, author, paragraph and image matched. The unchanged Ghost client returned the same ID, URL, authors and HTML. The separate publishing case checked metadata, projected URL and pagination.                                                                                                                                               |
| [Restricted post](../../packages/parity/image-views.ts)       | Republish the same card for members twice, starting once with each viewer. Both orders repeated each identity. Anonymous raw HTML and DOM withheld the paragraph and image URL and showed the prompt. A free member saw the excerpt and decoded the image. The keyed API withheld both with either cookie state. The [projection case](../../packages/parity/test/restricted.test.ts) also omitted access and rejected a Members identity token with 401. |
| [Withdrawal](../../packages/parity/test/withdrawal.test.ts)   | Admin reverted the public publication and both restricted publications to draft. Listing and browse returned 200 without the post, permalink and slug 404. A separate case retained a control post. The owner reopened the image and changed the title without changing its Lexical or HTML. A previously saved original media URL still returned the PNG.                                                                                                |

## Review findings and regression checks

- **Lost edits.** Phase 5 found Back during autosave, pending image navigation and unintended serialization on withdrawal. [The revised rule](../rulebook.md#preserve-edits-across-transitions) separates saved state, editor normalization and subsequent typing. On both sides a title save after importing a plain text node normalized it to `extended-text` with all other fields preserved. The Worker now avoids a background session refresh unmounting the editor on focus or reconnect. Before the fix the [expiry test](../../packages/parity/test/draft.test.ts) saw a refresh. Afterward, revocation still denied reads and saves with 403 and the unsaved title remained visible.
- **Theme and cache.** The original Worker returned no active theme at setup and 422 for restoring Source and uploading the Liquid port. It now lists and restores bundled Source. The exact four templates can also be loaded from R2. Upload alone preserved a warm hit. Activation changed the HTML marker and produced a miss. Altering any one template to use arbitrary raw output or adding another page returned 422 without replacing the live version. Repeated anonymous reads hit the cache. Member requests bypassed it. A [second local Worker](../../packages/parity/test/cache.test.ts) sharing D1 verified the separate text case. Ghost used repeated reads without asserting cache hits.
- **Private previews.** After withdrawal of the members-only post, the Worker previously exposed the full document to the simulated anonymous viewer. The [revised renderer](../../apps/worker/src/posts/public.ts) and Ghost both returned 200 with a prompt and no image or protected text for anonymous, 200 with the complete post for free and 404 for an unknown audience. Review caught a referrer meta tag overriding the Worker response header. Navigation from the private preview reproduced a referrer before the correction and sent none afterward. The Worker keeps previews on reviewed templates, outside shared caches and without scripts.
- **Sensitivity.** The [access rule](../rulebook.md#recheck-access-after-a-write) and [worked examples](../examples.md#change-access-with-warm-caches) require repeated browser and raw reads. Injecting the image URL into a copy of a warm restricted browse response failed on Ghost (25.85 s) and Worker (6.77 s). Changing member-only draft creation to 201 also failed on both. Normal runs passed again. A duplicate editor locator and a race opening the image picker were harness failures. The test now scopes the card to the body and waits for the Image option.
- **Visual review.** Independent comparison covered 12 pairs in ignored `packages/parity/test-results/pilot/`, matching listing and article for public, restricted anonymous and restricted member reads at 1280 × 800 and 390 × 844. The original image was left aligned and 23 px too high. The final image bounds rounded to (496, 414, 288, 112) and (51, 360, 288, 112). The prompt, lock icon, member heading spacing, navigation and footer were corrected. The reviewer rechecked both prompt headings after the final font change. One mobile footer differed by about a pixel. External requests were blocked. Ghost showed alt text for the unavailable cover and the Worker used gray. Loaded covers, full-page scrolling, focus and all control interactions remain unverified.

## Reproduce and measure

Use [Node 26.15.0 and pnpm 11.25.0](../../docs/workspace.md) with [the parity prerequisites](../../packages/parity/README.md). Start with both target variables unset. The persistent reference was used only for its smoke test.

```powershell
pnpm install --frozen-lockfile
node reference/checkout.mjs
node reference/smoke.mjs
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
node migration/manifest/generate.mjs
node --test migration/inventory/generate.test.mjs migration/manifest/generate.test.mjs migration/manifest/graph.test.mjs
pnpm parity --reporter=verbose
$env:PARITY_WORKER = "1"
try {
  pnpm parity draft.test.ts image.test.ts themes.test.ts member.test.ts staff- publishing.test.ts withdrawal.test.ts restricted.test.ts cache.test.ts --reporter=verbose
} finally { Remove-Item Env:PARITY_WORKER }
```

| Local Vitest elapsed seconds |           Ghost |                         Worker |
| ---------------------------- | --------------: | -----------------------------: |
| Staff session and guards     |   14.27 + 10.82 |                    2.83 + 1.59 |
| Member                       |           12.75 |                           3.00 |
| Draft                        |           12.79 |                           3.90 |
| Image lifecycle              |           40.42 |                          10.32 |
| Themes                       |           11.68 |                           2.98 |
| Publishing                   |            6.68 |                           3.92 |
| Withdrawal                   |           17.33 |                           5.07 |
| Restricted                   |           15.04 |                           5.34 |
| Cache                        |            7.78 |                           1.70 |
| Storage                      |            8.77 | 3.27 for six separate D1 tests |
| Full parity command          | 11/11 in 168.02 |                 10/10 in 44.58 |

Compared with Phase 5 (144.94 s and 38.89 s), the expanded suites took 23.08 s and 5.69 s longer. The image case now includes two restricted publications, theme activation, preview checks and multiple viewports. Setup differs by target. These durations cannot establish hosted performance. The final heading adjustment passed another three affected Worker cases in 20.92 s. Frozen installation, type-check, lint, format, build, Worker and reference smoke, diff checks and all 17 inventory and manifest tests passed. Regeneration accounted for 10,202 paths in 69 groups without cycles or missing providers. Vite still warns about large chunks.

### Roles and limits

The client lacked named roles. All 14 definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts received the role instructions and requested model and effort. Reported intervals overlap and include waiting. They are wall-clock observations. The client supplied no per-role token, compute or monetary usage counters.

| Role             | Model and effort    | Available elapsed observations                                                                                       |
| ---------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Orchestrator     | Current session     | About 34 min from preflight at 06:54 UTC to the work commit at 07:28 UTC, excluding tracker verification and handoff |
| reviewer         | gpt-6.3-astra high  | 9 min 44 s initial review and 2 min 51 s recheck                                                                     |
| rulebook_author  | gpt-6.3-astra xhigh | 21 min 52 s for source traces, rules and gaps                                                                        |
| complex_migrator | gpt-6.3-astra high  | 3 min 53 s theme restoration, 3 min 18 s withdrawal and 2 min 34 s session guard                                     |
| test_writer      | gpt-6.2-sol high    | No role total. Focused member comparisons 12.40 s and 3.50 s, deliberate failures 11.75 s and 2.60 s                 |
| visual_reviewer  | gpt-6.1-terra high  | 23 s initial comparison, 13 s recheck and 4 s final heading check                                                    |

### Remaining risk

- [G01](../gaps.md#g01) remains a blocker for large records. Both reopened 1,995,090 bytes. Ghost accepted 2,030,090 bytes while the pilot refused it. Hosted limits, D1 contention, Worker CPU and memory, R2 operation cost and cache locality are unmeasured.
- [G02](../gaps.md#g02) and [G03](../gaps.md#g03) include in-place reauthentication, a session check already in flight, reload recovery, richer cards and unsupported roles. The external Ghost Portal bundle was blocked. The shared member flow used controlled mail and browser requests.
- [G04](../gaps.md#g04) tracks a real difference. Ghost optimized the browser PNG from 1,987 to 1,622 bytes. The Worker served 1,987. The same smaller PNG round-tripped unchanged on both. Original and optimized variants need separate verification under #25.
- [G05](../gaps.md#g05) covers template and asset changes. An incompatible active R2 Source package after an upgrade returns 503 until bundled Source is reactivated or the package is replaced. Arbitrary uploaded themes retain a restricted sandbox. [X01](../gaps.md#x01) approves the theme format only.
- [G06](../gaps.md#g06) covers concurrent fills, distributed caches and additional viewer states. Ghost serializes the UUID on published API rows, even for members-only posts. The Worker omits this shareable preview capability. That field difference requires resolution under #39. Neither it nor the larger PNG difference is an approved exception.

## Resume

The CLI was signed out. Native blockers were read via GitHub REST. The verified owner connector advanced main with the expected parent and the fetched tree matched the reviewed index. One evidence comment and completion of #17 were confirmed. No Phase 6 blocker remains.

Use [`@prompts/phase-7.md`](../../prompts/phase-7.md). After closure, #18–21, #23–25, #28, #31, #37, #39 and #43 were open with #17 as their sole completed blocker. Recheck live dependencies before selecting a batch. No Phase 7 work, deployment or release began here.

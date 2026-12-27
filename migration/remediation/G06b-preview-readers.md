# G06b · Reader controls on a shared draft

27 December 2026 · [#129](https://github.com/lukonik/ghostflare/issues/129) · [Shared comparison](../../packages/parity/test/preview-readers.test.ts) · [Open work](../gaps.md#g06)

**The preview link chooses the draft content. The person opening it determines the subscription prompt and related articles.** For a guest opening the free view of a Harbor Pass draft, the [previous Worker](https://github.com/lukonik/ghostflare/blob/c580d75/apps/worker/src/source/index.ts#L307-L310) offered Upgrade your account. Ghost offered Subscribe now and Sign in. The first Worker run failed at that difference. The revised Worker matches both actions and their destinations.

Treat the UUID link as private. Anyone holding it can change the simulated audience. Choosing a paid view grants no access to other articles.

## Paired results

On Ghost 6.85.0 with SQLite and the Worker with local D1, the Owner created two paid tiers and saved a Harbor Pass draft with an introduction and a paragraph after a public preview divider. Each publication had the same three published articles and no starter post. Two members signed in via the local mailbox. One held a complimentary Harbor Pass throughout. The other started free, gained Harbor Pass and lost it in the same session. A third browser stayed signed out. The [complimentary tier fixture](../../packages/parity/ghost-complimentary-tiers.cjs) reports provider readiness during local member writes without a Stripe client.

Chrome visited the five explicit queries on each publication’s own draft URL for each reader at 1280 × 800 and 390 × 844 before, during and after the grant. The reader order reversed during the grant. These 90 navigations per site returned 200 without redirects. The title and introduction were visible throughout. The response HTML, DOM and visible paragraph agreed.

| Query after `/p/{uuid}/?` | Protected paragraph on Ghost | Protected paragraph on Worker | Prompt on both sites |
| --- | --- | --- | --- |
| `member_status=free` | Hidden | Hidden | Harbor Pass required |
| `member_status=anonymous` | Hidden | Hidden | Harbor Pass required |
| `member_status=paid` | Visible | Visible | None |
| `member_status=paid&member_tier=harbor-pass` | Visible | Visible | None |
| `member_status=paid&member_tier=channel-pass` | Hidden | Hidden | Harbor Pass required |

The 54 restricted views per site showed “This post is for subscribers on the Harbor Pass tier only”. In the 18 restricted guest views, **Subscribe now** linked to `#/portal/signup`. The question “Already have an account?” appeared before **Sign in** (`#/portal/signin`). All 36 restricted signed-in views had only **Upgrade your account** (`#/portal/account/plans`), even for a Harbor Pass holder simulating a visitor. The check covers visible labels, link fragments and `data-portal` values.

| Actual reader | Crew notices · members | Pilot notices · paid | Berth notices · Harbor Pass |
| --- | --- | --- | --- |
| Guest | Locked | Locked | Locked |
| Free member before grant and after revocation | Excerpt | Locked | Locked |
| Same member during grant | Excerpt | Excerpt | Locked |
| Second member throughout | Excerpt | Excerpt | Locked |

Each related title appeared in every view. Both sites showed the lock without the protected excerpt or showed the excerpt without a lock. The comparison checked the raw response and DOM for each protected marker and checked visible text on each card. Source queries posts with authors and omits tiers. Even the matching member saw a locked tier card. The [live article comparison](../../packages/parity/test/tier-access.test.ts) checks access to the article itself separately.

**Privacy and state.** All preview responses included `no-store`. The first baseline assertion expected a literal `private` directive for every reader. Ghost [uses different profiles](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/web/middleware/frontend-caching.js#L65-L80). The final check also requires `max-age=0` for Ghost guests, `private` for signed-in Ghost readers and `private` without a Worker cache marker for all Worker readers. Before the visits and after each width at each stage, the Admin read retained the draft ID, title, slug, timestamp, visibility, tier and Lexical document. Both the anonymous permalink and keyed Content API slug returned 404 without the draft text in all seven rounds. A second local Worker handled these anonymous checks.

## Sources

The [preview controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/services/routing/controllers/previews.js#L28-L40) passes the audience to the [preview endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/previews.js#L13-L46). The [route tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-frontend/preview-routes.test.js#L144-L205) cover simulated access. [Theme options](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/services/theme-engine/middleware/update-local-template-options.js#L27-L48) supply the actual reader to the [prompt](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/helpers/tpl/content-cta.hbs#L25-L30) and [related query](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/helpers/get.js#L437-L440). See the [Source fixture](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/utils/fixtures/themes/source/post.hbs#L63-L75).

The Worker [preview route](../../apps/worker/src/posts/public.ts) passes the filtered article into rendering. [Source](../../apps/worker/src/source/index.ts) receives a preview flag and the actual reader state. The [prompt](../../apps/worker/src/source/upgrade.liquid) checks article access before selecting links from that state. The related query, grant rules and cache policies are unchanged. See [G06b](../audit/follow-ups.md#g06--reader-access-and-caching), [manifest](../manifest.json), stories 10, 12, 15 and 17–19 and ADRs 0004, 0005, 0009 and 0010.

## Reproduce

Use the [reference](../../docs/reference.md), [workspace](../../docs/workspace.md) and [shared preview commands](../../packages/parity/README.md#compare-readers-of-a-shared-draft). Ghost passed first. Both sites caught an upgrade destination substituted into a copy of the guest signup link at **before-guest-free reader actions**. Both passed after restoration.

For the adjacent comparisons put OpenSSL on the process path for the private HTTPS fixture. Run from the repository root with the Worker built and `PARITY_TARGET` unset.

```powershell
try {
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/related-posts.test.ts test/tier-access.test.ts test/tier-admin.test.ts test/restricted.test.ts test/preview-dividers.test.ts test/page-uuid.test.ts test/pages-source.test.ts test/source-metadata.test.ts test/default-readers.test.ts test/subscription-readers.test.ts test/private-preview.test.ts test/draft.test.ts test/content-client.test.ts test/newsletter-editor-share.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
node migration/audit/content.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs
node --test migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

Across the 14 adjacent files, Ghost passed 18 cases and skipped the Worker-only member details check. The Worker passed all 19, including the private preview despite local certificate warnings. With the focused comparison, each site passed 19 shared cases across 15 files. An earlier Worker invocation selected no files because its filter was unset. The explicit list above ran the full group.

The pinned checkout, reference startup, smoke and shutdown, frozen install, build, typecheck, lint, formatting, 188 database tests and 127 Worker tests passed. Vite warned about large chunks. All 25 content observations agreed. All 214 migration checks passed. Inventory covered 10,202 paths across 69 groups. Manifest regeneration preserved the previous records. The release audit retained 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 615 operations and 86 files, including four operations and one file here.

## Review and limits

Independent code review found no blocker in the separation of preview access and theme membership. It noted that the question before Sign in lacked an automated check. The final comparison also checks that text and the visibility of allowed card excerpts. Both targets passed again.

Independent evidence review reconciled the assignment, view counts, manifest and audit totals. Independent visual review compared 16 full-page pairs in the ignored `packages/parity/test-results/preview-readers/` directory. Eight scenes at each width agreed on the prompt, links, protected paragraph, related locks and excerpts. In the full views, **Read more** and the content below it began about 48 pixels higher on the Worker. See `before-guest-paid-390` and `granted-changing-harbor-1280`. The restricted views aligned. Keep spacing and the [public discussion comparison](../gaps.md#g05) open under G05f.

The screenshots sample the matrix. Playwright routing disables browser caching. Response directives and fresh reads do not establish hosted cache behavior. The Worker keeps previews script-free. Opening Portal, focus, billing, other signup policies, pages, bare UUID redirects, metadata and live settings changes remain outside this comparison. [G06b](../gaps.md#g06) still includes gifts, other card grants and personalized API output. No new exception, real mail, payment, deployment, tag or release. Leave [#45](https://github.com/lukonik/ghostflare/issues/45) open.

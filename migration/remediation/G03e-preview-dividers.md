# G03e · Two public preview dividers

24 December 2026 · [#85](https://github.com/lukonik/ghostflare/issues/85) · [Audit proposal](../audit/follow-ups.md#g03--editing-and-conversion) · [G03](../gaps.md#g03) · [G08](../gaps.md#g08)

**The first divider determines where the preview ends.** A second divider does not expose the paragraph between the two. The [Worker at a658d2d](https://github.com/lukonik/ghostflare/tree/a658d2db0453259fc79a509668879ea5aad3f99d) already matched Ghost 6.85.0 in the cases below. This closes a gap in the [single-divider evidence](../gaps.md#g03). No product code or exception changed.

## Decision and source

[Stories 7, 10, 12, 13, 18, 19 and 22](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) require the saved document and access decisions to agree across staff, readers, subscribers and clients.

- Ghost [renders a changed document](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L823-L860) with [one comment per paywall](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/paywall/paywall-renderer.ts#L6-L15). A [draft preview](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/previews.js#L14-L47) supplies a simulated viewer. [Post gating](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js#L82-L121) truncates denied HTML at the first comment and derives plaintext and excerpts again. A [text projection](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts#L11-L29) still loads HTML for that check. See the [empty and nonempty preview tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/api/endpoints/utils/serializers/output/utils/post-gating.test.js#L94-L121).
- A divider [splits newsletter recipients](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L473-L518) even on a public post. Ghost [truncates the article](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L593-L644) for a reader without paid or selected-tier access before [choosing preheader text](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1259). The [audience tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/services/email-service/email-renderer.test.js#L2799-L2855) exercise a single boundary.
- The Worker [renders the nodes](../../apps/worker/src/posts/lexical.ts), applies access to [drafts](../../apps/worker/src/posts/public.ts) and [published reads](../../packages/database/src/index.ts), then generates [Content API fields](../../apps/worker/src/posts/content.ts) and the [feed](../../apps/worker/src/posts/rss.ts). [Delivery](../../apps/worker/src/posts/delivery.ts) renders each subscriber's message with the same [email rules](../../apps/worker/src/posts/email.ts) as Admin previews.

## Web and Content API

The [web comparison](../../packages/parity/test/preview-dividers.test.ts) uses two posts on separate disposable publications. The paid post opens with a public paragraph. The selected-tier post begins with the divider itself. Both have distinct paragraphs between and after the two markers.

| Action | Ghost and Worker |
| --- | --- |
| Save through Admin, publish publicly, then restore the original restriction | Each write and fresh read kept the Lexical children, two HTML comments and complete staff plaintext and excerpt. Before publication the ordinary page and keyed slug returned 404. |
| Preview each draft as anonymous, free, paid, matching tier and another tier | The first two saw the opening or an empty preview and one access prompt. Paid and matching viewers saw both paragraphs. The other tier saw the full paid post and an empty selected-tier preview. |
| Repeat the home, article, RSS, keyed slug and projected browse URLs | Both paragraphs appeared while public. After restriction the title remained, the paid opening survived and neither protected paragraph appeared. The Worker confirmed cache hits on the second read through a second local instance. |
| Grant then revoke a complimentary tier in the same reader session | The free reader saw the preview, then the complete article, then the preview again. Anonymous reads stayed restricted. A member cookie never unlocked the keyed API. The browse query omitted HTML and access but returned the same allowed plaintext and excerpt as the slug. |

The test checks raw responses, the article DOM, visible paragraphs and the upgrade prompt. Repeated Ghost responses establish the result on those requests. They do not establish a cache hit.

## Newsletter previews and delivery

The [Admin comparison](../../packages/parity/test/newsletter-dividers.test.ts) saves public and paid drafts with an email-only note before the first divider. The note appears in email and stays out of saved web HTML and plaintext. The [delivery comparison](../../packages/parity/test/newsletter-preheader-delivery.test.ts) sends two equivalent editions to a local receiver. Each reaches one free and one complimentary subscriber exactly once. The unsubscribed member receives neither.

| Audience | Public edition | Paid edition |
| --- | --- | --- |
| Free preview and subscriber | All paragraphs and the note in the article and preheader | Opening and note only, one upgrade invitation and no protected text in HTML, plaintext or preheader |
| Paid preview and complimentary subscriber | Complete article with the note, web text in the preheader | Complete article with the note, web text in the preheader |
| Unfiltered staff preview | Same as the paid preview | Same as the paid preview |

All six previews and four submissions agreed per publication. The free subscriber received the paid edition without either protected paragraph. The [complimentary tier fixture](../../packages/parity/ghost-complimentary-tiers.cjs) reports provider readiness only during local tier writes. No payments or external mail were involved.

## Independent review and limits

Independent code review identified two possible false passes. The listing and feed now have to retain the title even when no opening paragraph is visible. The newsletter checks inspect decoded article text as well as raw HTML so formatting cannot hide a leaked phrase. Both targets passed the strengthened checks. Re-review cleared the changes. Independent evidence review matched the results and manifest assignments and caught a case-sensitive test filter. The separate commands below select both web and newsletter controls.

The scope is two top-level Lexical dividers written through Admin. Insertion shortcuts, restricted nested cards, individual web audiences, tier-specific delivery with two dividers, inbox layout and distributed caches remain open. This batch changed no interface layout.

## Reproduce

Use the [workspace](../../docs/workspace.md), [reference](../../docs/reference.md) and [controlled mail setup](../../packages/parity/README.md#compare-newsletter-delivery). The new comparisons need loopback ports 37300–37301, 37700–37701 and 37800 on Ghost. Run from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/preview-dividers.test.ts --mode changed --testTimeout=240000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/newsletter-dividers.test.ts test/newsletter-preheader-delivery.test.ts -t 'repeated dividers' --mode changed --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/preview-dividers.test.ts test/tier-access.test.ts test/restricted.test.ts test/newsletter-preview.test.ts test/newsletter-cards.test.ts test/newsletter-delivery.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/newsletter-dividers.test.ts test/newsletter-preheader-delivery.test.ts test/newsletter-button-visibility.test.ts test/newsletter-paragraph-helpers.test.ts test/newsletter-preheaders.test.ts test/mobiledoc-email-cta.test.ts test/mobiledoc-email.test.ts --testTimeout=420000 --reporter=verbose
done
pnpm typecheck
pnpm lint
pnpm format:check
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
pnpm --filter @ghostflare/database exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
node migration/audit/content.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

Changed mode must fail four checks on each publication. It adds the middle paragraph to the warm paid article and a free email preview, and the last paragraph to a projected tier excerpt and a free subscriber's preheader. Only disposable comparison results change. The web and email controls ran separately on each target.

## Verification

All 19 shared tests across 13 files passed on both targets. Ghost skipped the Worker-only test for retrying a throttled submission and stopping after an unknown provider outcome. The Worker passed that test too. All 102 Worker and 172 D1 tests passed with one test worker.

All four deliberate differences were detected on both targets. The reference pin, smoke test and shutdown, frozen install, build, typecheck, lint and formatting passed. Sandbox restrictions on the Ghost mail fixture and Wrangler log cleared on rerun. Vite retained the large chunk warning. The first content audit encountered a locked SQLite database while seeding the offer. A fresh unchanged run matched all 25 observations.

The inventory, manifest regeneration and verification, 131 migration tests and release audit passed. The original 37 scenarios still cover 359 operations in 66 files. Remediation adds 239 operations and 64 files, including eight operations and two new files for #85. The delivery check extends the existing file from #82.

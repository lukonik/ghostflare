# G03e and G06b · Unrecognized web segments on buttons

25 December 2026 · [#101](https://github.com/lukonik/ghostflare/issues/101) · [Card audiences](../audit/follow-ups.md#g03--editing-and-conversion) · [Reader access](../audit/follow-ups.md#g06--reader-access-and-caching)

With complete web and email settings, a top-level button with an unrecognized web segment stays editable. **Nobody sees the button on the website, even when guests are allowed.** The newsletter still uses the saved email segment.

## Decision and source

[Stories 7, 10, 12, 13, 15, 16, 18, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) require preserving the saved card and both audience choices.

The Ghost 6.85.0 [button renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/button/button-renderer.ts#L17-L29) passes each format to [renderWithVisibility](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L188-L256). The [pinned tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/utils/visibility.test.ts#L428-L442) cover both guest choices with `status:gold`. Even [reversing the combined segment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/utils/visibility.test.ts#L331-L343) changes its meaning. Ghost checks the exact string independently for each channel.

## Reproduction

As owner, create a draft post and page with just a linked button. Start with the free web segment, save, then use the returned revision to change the button to the following setting. Repeat with the guest flag disabled.

```json
{
  "web": { "nonMember": true, "memberSegment": "status:gold" },
  "email": { "memberSegment": "status:free" }
}
```

Both publications returned 201 on the four initial drafts. Ghost accepted all four edits with 200, retained `status:gold` and returned null HTML and excerpt. The [Worker at 1a416da](https://github.com/lukonik/ghostflare/blob/1a416da51753ee78bf6323a5440c1454298cba79/apps/worker/src/posts/lexical.ts#L65-L131) returned 422 for each edit. After the fix the same four Worker edits returned 200. Fresh reads preserved the audience settings, null HTML and null excerpt.

The seven shared comparisons below passed first on Ghost. On the previous Worker, three edits of published posts failed with 422 before the page checks. Four attempts to create drafts for readers and newsletters also returned 422. Two [unit cases](../../apps/worker/test/newsletter.test.ts) failed validation.

The [Worker schema](../../apps/worker/src/posts/lexical.ts) now tries the known audiences first. For a button with a boolean guest flag and complete, string-valued segments, the fallback gives the rendering view an empty web audience. It leaves the saved visibility and email selection intact. The renderer still checks the original and decoded destinations before omitting the web link.

## Edits and readback

The [Admin comparisons](../../packages/parity/test/rich-card-api.test.ts) started with a visible button and a warm public address. They used both guest choices with `status:gold` and disabled guest access with the literal `unknown` from the [earlier refusal](G03e-paid-buttons.md#open-differences). Each had an explicit combined email audience.

| Check | Observed result |
| --- | --- |
| Edit and reopen the published post and page | All six edits returned 200 on both sites. Staff received the original Lexical values, null HTML and excerpt and no plaintext field. The label and destination disappeared from the same public addresses. Repeated Worker reads reported cache hits before and after each edit. |
| Read each item by slug with a Content API key | The items remained accessible. HTML and excerpt were null. The projection requesting only plaintext and excerpt omitted HTML and plaintext. After saving a custom excerpt, both excerpt projections returned the custom text. |
| Omit the email object or replace the web segment with null | Each of the twelve Worker edits returned 422. A fresh read retained the saved document, HTML, excerpt, published status and revision. These are Worker controls. |

## Reader access

The [reader comparison](../../packages/parity/test/web-button-visibility.test.ts) placed two buttons with opposite guest flags between paragraphs. Both used `status:gold`. Both sites retained the two cards on creation, reread and publication. Web HTML contained just the paragraphs. Two line breaks separated the sentences in the derived text.

- Anonymous, free and paid draft simulations omitted both labels and destinations from the raw body and DOM. Both paragraphs remained visible.
- One of two signed-in free members gained and lost a complimentary subscription. The other stayed free. Neither member nor the guest saw a button, a marker or an upgrade prompt. Live Open Graph, Twitter and Article descriptions matched the two sentences.
- Repeated homepage, permalink, RSS, keyed slug, browse and search reads omitted both links and labels. The Worker reported hits on the repeated anonymous requests. The three keyed responses also agreed with a member cookie during the grant and after revocation.

## Newsletter selection

The [preview](../../packages/parity/test/newsletter-button-visibility.test.ts) and [delivery](../../packages/parity/test/newsletter-preheader-delivery.test.ts) comparisons used two different links. Both buttons had `status:gold` on the web. The first disabled guest access and selected free subscribers by email. The second enabled guest access and selected paid subscribers.

| Audience | Preview and local delivery |
| --- | --- |
| Free | Only **Reserve a berth** appeared. |
| Paid preview and complimentary subscriber | Only **Visit the quay** appeared. |
| Unfiltered preview | Neither button appeared. The email note remained. |
| Unsubscribed member | No submission. |

The preheaders and plaintext matched the selected links. The local provider accepted exactly two messages. Each tracked link matched between the message HTML and plaintext and returned 302 to its intended destination with the expected attribution. No external destination was followed.

Six additional previews used one button as the entire draft. The combined email segment showed the link in all three previews. The empty segment hid it in all three. With no web text or custom excerpt, all six used the [title fallback](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1259) for the preheader.

## Review and limits

Independent code review compared 242 complete combinations of guest flag, web string and email string against the pinned functions individually and together. The reader and email outputs agreed. Six legacy controls, 24 malformed or conflicting settings and a decoded invalid link behaved as expected. Review clarified the distinction between the initial draft probe and the published post failures. The saved visibility claim leaves ordinary URL resolution unchanged.

Independent visual review checked seven pairs of 1280 × 83 article crops in `packages/parity/test-results/web-button-unknown/`. Neither button appeared. Paragraph placement and spacing matched. Worker lettering looked slightly heavier, as in [G05f](G03e-web-buttons.md#open-differences). These captures cover the desktop article body only.

Ghost included filtered sharing descriptions on draft previews and the Worker omitted the metadata. The earlier [search and draft metadata decisions](G03e-web-buttons.md#open-differences) stay open. This comparison stores no restricted web markers. A [missing email object invokes legacy conversion](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L56-L62), which can widen access. Other incomplete settings, nested cards, other card types, editor controls, gifts and hosted caches remain separate. No exception was approved.

## Verification

Both sites detected all seven deliberate changes. Three projected page responses acquired an unexpected plaintext field. The article comparison caught a button label in a browse excerpt. The newsletter checks caught an extra link in the unfiltered preview, a link in place of a title and the free subscriber’s label in the complimentary subscriber’s preheader.

After restoration, all 122 shared comparisons in 20 files passed on Ghost and the Worker. The Worker also passed the delivery recovery check that Ghost skips. These runs included the earlier audience settings, other restricted cards, page edits, cache invalidation, reader grants, search and newsletter controls.

The [content audit](../audit/content.mjs) matched on all 25 observations. Twelve keyed resources returned 200 for GET and HEAD. The absent offer returned 404. All thirteen returned 204 for OPTIONS with wildcard access across the three methods. All three limit checks returned 200 and both draft writes returned 201. Five archive reads matched, including a 404 on page 999. The privacy update returned 200 and the enabled flag survived a fresh read.

The pin, reference smoke check and shutdown, frozen install, build, typecheck, lint, formatting, 123 Worker tests, 178 D1 tests and 163 migration checks passed. Vite warned about chunk size. Inventory and manifest verification covered 10,202 paths in 69 groups. The release audit retained the original 37 scenarios, 359 operations, 66 comparison files and 95 proposals. The remediation index now covers 448 operations and 65 additional comparison files. This comparison added 13 operations across two groups and reused four files.

## Reproduce the comparisons

Use the [workspace](../../docs/workspace.md), [pinned reference](../../docs/reference.md) and [isolated mail setup](../../packages/parity/README.md#compare-newsletter-delivery). Run from the repository root. Only the changed runs should fail. Omit `--mode changed` and retain the name filter to repeat just the seven new comparisons.

```sh
pnpm install --frozen-lockfile
node reference/checkout.mjs
docker compose -f reference/compose.yaml up -d --wait
node reference/smoke.mjs
docker compose -f reference/compose.yaml down
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts -t 'unknown web' --mode changed --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/preview-dividers.test.ts test/newsletter-cards.test.ts test/restricted.test.ts test/rich-cards.test.ts test/newsletter-preheaders.test.ts test/newsletter-delivery.test.ts test/content-search-index.test.ts test/pages-api.test.ts test/pages-source.test.ts test/related-posts.test.ts test/tier-access.test.ts test/cache.test.ts test/source-metadata.test.ts test/mobiledoc-buttons.test.ts test/page-relations.test.ts test/content-client.test.ts --testTimeout=420000 --reporter=verbose
done
pnpm typecheck
pnpm lint
pnpm format:check
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
pnpm --filter @ghostflare/database exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
node migration/audit/content.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs --write
node migration/manifest/generate.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

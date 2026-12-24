# G03e and G06b · Image audiences

25 December 2026 · [#97](https://github.com/lukonik/ghostflare/issues/97) · [Card visibility](../audit/follow-ups.md#g03--editing-and-conversion) · [Reader access](../audit/follow-ups.md#g06--reader-access-and-caching)

**A public article can show an image to members on the site and send it only to free subscribers.** The web setting covers the figure, responsive sources, alternate text, title, caption and destination together. The newsletter uses its own selection. This controls what a publication includes in each response. An upload URL that a reader already knows can still serve the file.

## Decision and source

[Stories 7, 8, 10, 12, 13, 15, 16, 18, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) and [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) require editable images, reader access, newsletter selection and Source presentation. The [prior image checks](G03b-images.md) covered direct conversion and public figures. These checks exercise top-level Lexical images with both current audience objects present.

- Ghost 6.85.0 saves [image visibility](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/image/ImageNode.ts#L19-L48). Its [renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/image/image-renderer.ts#L41-L222) omits a blank source and applies [visibility](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L192-L295) to the assembled figure. The [upstream image tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/nodes/image.test.ts#L160-L219) cover independent web and email gates.
- [Reader access](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/content-gating.js#L180-L207) depends on the guest flag or the signed-in reader’s segment. The [post serializer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js#L82-L121) derives text after filtering.
- [EmailRenderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L740-L828) converts figures and captions to divs before producing plaintext. With stored text, no custom excerpt and a restricted card, it derives the [preheader](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1259) from the filtered email.

## Post and page edits

The [Admin comparison](../../packages/parity/test/rich-card-api.test.ts) published a post and a page with a linked 1800 × 700 local image as the entire body. Repeated visits proved the figure was public. The edit changed only the card visibility.

```json
{
  "web": { "nonMember": false, "memberSegment": "status:free,status:-free" },
  "email": { "memberSegment": "status:free" }
}
```

Ghost accepted both edits with 200. The [previous Worker](https://github.com/lukonik/ghostflare/blob/9582a1f7ded5bae7887382fc93aa8dfcd4e4182a/apps/worker/src/posts/lexical.ts#L208-L225) returned 422 on both edits and three draft creates that Ghost accepted with 201. The Worker unit check failed on the web flag and segment. The [renderer](../../apps/worker/src/posts/lexical.ts) now validates the [whole image](../../apps/worker/src/posts/image-card.ts) before applying the existing web gate. Blank figures leave no marker. The [reader filter](../../packages/database/src/web-cards.ts) runs after post access. The original Lexical stays editable.

| Observation | Ghost and corrected Worker |
| --- | --- |
| Initial public reads | Article and keyed HTML include the caption, title, alt, attributed link and 600, 1000, 1600 and 1800 pixel candidates. Without body text the excerpt is null and plaintext is absent. |
| Edit and fresh Admin read | Published status, original node and both audience objects persist. The stored gate encloses the whole figure. Plaintext and excerpt contain the two surrounding line breaks. |
| Anonymous and keyed reads after the edit | No image details or gate markers in the public body. Keyed access remains true. HTML, plaintext and excerpt retain the two line breaks, including the text fields when HTML is omitted. The Worker reported cache hits on repeated reads before and after the edit. |

Five refused edits per resource returned 422 with a validation error on the Worker. The inputs omitted the email object, used an unknown web segment or supplied an invalid source, link or caption anchor on a card hidden from all web readers. The status, timestamp, Lexical, HTML, plaintext and excerpt survived every refusal. These are Worker validation checks.

## Readers and Source

The [article comparison](../../packages/parity/test/web-button-visibility.test.ts) placed two captioned, linked panoramas between public paragraphs. The first required a member. The second required paid access. Both publications returned the following views in draft simulations and on the live article.

| Reader | Turquoise timetable | Coral invitation |
| --- | --- | --- |
| Guest | Hidden | Hidden |
| Free member | Visible | Hidden |
| Complimentary member | Visible | Visible |
| First member after revocation | Visible | Hidden |
| Second free member throughout | Visible | Hidden |

The full document survived publication. Raw responses, the DOM, decoded images, responsive attributes and attributed destinations agreed. Article, Open Graph and Twitter descriptions omitted both captions. The two figures left six line breaks between the paragraphs even when only one was visible. Repeated listings, articles, RSS, keyed slug and browse responses and search omitted the images. Keyed requests retained that public view with the changing member’s cookie.

Independent visual review found a 20px excess gap before the second image in the complimentary view. The computed margin was 48px on the Worker and 28px on Ghost, also in the paid draft. The [Source rule](../../apps/worker/src/source/screen.css) now keeps 48px after a paragraph and uses the ordinary 28px gap after a captioned image. On recheck, all seven desktop pairs in `packages/parity/test-results/web-image/` agreed on image count, placement and centered captions. Both second images began at y=418 in the article crop.

## Newsletter text and delivery

The [fixture](../../packages/parity/newsletter-images.ts) uploaded four 288 × 112 images. The [previews](../../packages/parity/test/newsletter-preheaders.test.ts) and [local submissions](../../packages/parity/test/newsletter-preheader-delivery.test.ts) checked source, dimensions, alternate text, links and captions. The first two recipient columns cover both preview and delivery.

| Image | Web | Email | Free | Paid or complimentary | Unfiltered preview |
| --- | --- | --- | --- | --- | --- |
| Harbour | Members | Free | Yes | No | No |
| Island | Nobody | Paid | No | Yes | No |
| Channel | Members | All | Yes | Yes | Yes |
| Quay | Members | Nobody | No | No | No |

The unsubscribed member received nothing. Four local redirects returned 302 to the selected attributed destinations. The preheader used the original links and delivered plaintext used the tracking links. All delivery used a local provider.

**G08b.** The first Worker correction inserted a blank line between adjacent images. Ghost joins the first inline caption directly to the second link. Independent code review identified another boundary. In a fourth, free preview, the intervening paid-only image disappears and the second visible caption starts with a paragraph. Ghost keeps the second link on the first line and breaks before its caption. The Worker broke before the link as well, in both plaintext and the preheader. The [text converter](../../apps/worker/src/posts/plaintext.ts) now removes the presentation wrappers before processing paragraph boundaries.

## Review and limits

Independent code review cleared the revised gate, text conversion and Source rule. The [audit assignments](../audit/remediation.mjs) and [checks](../audit/remediation.test.mjs) cover three Koenig and twelve Ghost operations in the [manifest](../manifest.json). Both groups remain in progress.

- **G06b and G12b.** The tested image captions were absent from search on both publications. The [decision about other restricted text](G03e-web-buttons.md#open-differences) remains open. Ghost supplied sharing metadata in simulated drafts while the Worker omitted it. No exception was approved.
- **G05f.** The seven pairs cover 1280px desktop article crops. They do not establish mobile layout, input focus or full-page typography. [Captionless pairs](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/src/cards/css/gallery.css#L6-L48) and full-width pairs need separate comparisons.
- **G03e.** Legacy and incomplete settings, insertion controls, nested cards, feature images, direct asset permissions, gift access and hosted caches remain separate. The earlier [conversion](G03b-images.md) and [callout](G03e-callout-visibility.md) evidence still applies.

## Verification

Both targets detected all six deliberate changes. The two edit checks inserted a hidden caption into copies of the projected excerpts. The article check put one into a keyed browse response. The email checks substituted incorrect alt text, cleared both observed redirect destinations for the paid recipient and removed the second visible link from the paragraph preview’s preheader.

All 25 [content observations](../audit/content.mjs) agreed. The 13 Content paths returned matching GET, HEAD and OPTIONS status codes and origin headers, including the missing and active offers. All three listing caps returned 200. Both draft creates returned 201. The five archive responses matched in status and post order. The privacy update returned 200 and the setting remained enabled.

All 87 shared cases in 24 files passed on each publication after restoration. One Ghost image workflow timed out waiting for Koenig’s slash menu. It passed on an unchanged, isolated retry and counts once. The additional delivery recovery case ran only on the Worker and passed.

The reference pin, smoke check and shutdown, frozen install, build, typecheck, lint, formatting, 115 Worker tests, 178 D1 tests and 155 migration checks passed. Vite warned about large chunks. Inventory accounted for 10,202 paths without omissions or duplicates. Manifest regeneration and verification passed. The release audit retained all 95 proposals, 37 scenarios, 359 operations and 66 original test files. Remediation now covers 393 operations in 65 additional test files.

## Reproduce

From the repository root, use the [workspace](../../docs/workspace.md), [pinned reference](../../docs/reference.md) and [local provider](../../packages/parity/README.md#compare-newsletter-delivery). The command with `--mode changed` should fail six selected comparisons on each publication. Run the remaining commands with the ordinary responses. Large groups can run one file at a time.

```sh
pnpm install --frozen-lockfile
node reference/checkout.mjs
docker compose -f reference/compose.yaml up -d --wait
node reference/smoke.mjs
docker compose -f reference/compose.yaml down
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-preheaders.test.ts test/newsletter-preheader-delivery.test.ts -t 'members-only image|restricted images|image newsletter|paragraph caption starts' --mode changed --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-preheaders.test.ts test/newsletter-preheader-delivery.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/newsletter-cards.test.ts test/newsletter-delivery.test.ts test/mobiledoc-images.test.ts test/mobiledoc-images-editor.test.ts test/image.test.ts test/feature-images.test.ts test/responsive-images.test.ts test/image-variants.test.ts test/rich-cards.test.ts test/restricted.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/preview-dividers.test.ts test/content-search-index.test.ts test/content-client.test.ts test/pages-api.test.ts test/pages-source.test.ts test/related-posts.test.ts test/tier-access.test.ts test/cache.test.ts test/source-metadata.test.ts test/page-relations.test.ts --testTimeout=420000 --reporter=verbose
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

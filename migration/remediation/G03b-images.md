# G03b · Legacy image cards

24 December 2026 · [#74](https://github.com/lukonik/ghostflare/issues/74) · [Proposal](../audit/follow-ups.md#g03--editing-and-conversion) · [Gap register](../gaps.md#g03)

An integration can send a Mobiledoc image to a new publication. The writer needs to reopen the image in Koenig, edit its caption and publish it without losing the upload or exposing the draft. [Stories 7–11, 13, 15, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md), [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) apply. This extends the [paragraph](G03b-mobiledoc.md) and [code and divider](G03b-code-cards.md) comparisons. It requires no publication import.

## Source and scope

- On [save](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L775-L853), Ghost converts a changed Mobiledoc and clears the legacy field. The Worker [reuses the converter](../../apps/worker/src/posts/lexical.ts). [Card sections](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-converters/src/mobiledoc-to-lexical.ts#L407-L435) carry the [image payload](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-converters/test/mobiledoc-to-lexical.test.ts#L2386) into Lexical. A [GIF payload type](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-converters/test/mobiledoc-to-lexical.test.ts#L2669) cannot replace the image node type. This path bypasses the legacy DOM card renderer.
- [ImageNode](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/image/ImageNode.ts#L6-L15) declares two URL fields and an HTML caption. The Worker [compares revisions](../../apps/worker/src/posts/admin.ts) before [expanding publication paths](../../apps/worker/src/posts/card-html.ts). It validates caption markup, link destinations and media references. External images stay references. Only URLs matching the publication’s upload path get local resize candidates. The separate feature image and file upload requirements are unchanged.
- The [image renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/image/image-renderer.ts#L45-L219) omits a blank source, puts the caption outside the image link and [selects available widths](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/get-available-image-widths.ts). The [email service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L741-L770) restores dimensions after inlining styles and converts figures and captions to divs. The [Worker renderer](../../apps/worker/src/posts/image-card.ts) uses a separate view of the dimensions for each output and preserves the saved field types.

## Expected and observed

Both shared workflows passed on Ghost 6.85.0 and failed on the [original Worker](https://github.com/lukonik/ghostflare/tree/7366505470a9343ab41712a14177164432a8edbb). The Worker rendered caption tags as visible text on creation, rename, reread and after the Koenig edit. The Admin integration could not replace the post image card using root-relative paths. An earlier comparison of 23 individual post drafts found 17 refusals with 422 on the Worker. All 23 returned 201 on Ghost.

The [API comparison](../../packages/parity/test/mobiledoc-images.test.ts) uses a synthetic Owner, the unchanged Admin client, a publication-issued Content key and an anonymous reader. Each site receives the same 1800 × 700 PNG fixture and the same image metadata. Only the origin, generated identifiers and upload URLs vary.

| Action | Ghost 6.85.0 | Corrected Worker |
| --- | --- | --- |
| Create a post and a page with a 0.3.1 image card, then rename and reread | 201, then 200. The image stays between both paragraphs. Mobiledoc is null. The span in the caption renders and the saved Lexical stays unchanged on rename | Same on both resources |
| Replace the image card through the integration with a 0.3.2 wide card using the same PNG | 200. Source, image link and caption anchor become absolute. The title and quoted alt survive. Web candidates are 600, 1000, 1600 and 1800 pixels with a 1200px display rule. Plaintext and excerpt contain just the paragraphs | Same on save and fresh read |
| Send a stale original, a stale root-relative repeat and a missing card reference | 409 twice naming Lexical and the winning revision, then 422 for invalid Mobiledoc. All three rereads retain the winner | Same after each refusal |
| Check UUID previews, anonymous Source and keyed Content reads, then publish | Both previews show the wide card. The two public routes return 404 before publication and 200 with the saved web image afterward. Content omits editable formats | Same for post and page |
| Preview a post newsletter for a free reader | The image uses a 1600px PNG displayed at 600 × 233 without a web candidate list. The text includes the image destination, caption and caption link | Same including the retrieved PNG width, figure and caption divs, links and text between paragraphs |
| Submit an external GIF reference with a conflicting type, a blank source and an upload without dimensions | Three 201s per resource. The image type survives. The blank card stays in Lexical but produces no figure. The dimensionless card has no width or height | Same. No external asset was requested by the test |

## Independent review

The [editor comparison](../../packages/parity/test/mobiledoc-images-editor.test.ts) opens a second 0.3.1 draft with an uploaded 288 × 112 PNG. A writer extends the italic caption, saves, reopens and publishes. The image decodes at its original dimensions. The final caption keeps the emphasis, and the alternate text and both adjacent paragraphs survive.

The first desktop comparison caught a layout difference after the HTML agreed. The Worker used 17px left-aligned text with no top margin and 28px above the next paragraph. The [Source fixture](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/utils/fixtures/themes/source/assets/built/screen.css) and running Ghost use a centered 14px caption with a 12px top margin and 48px above the paragraph. The new assertion failed on the intermediate Worker and passed after the [style change](../../apps/worker/src/source/screen.css). Independent review of both updated pairs confirmed the article layout at 1280 × 800. At 1280 × 720 the reopened editors differ by about one pixel and Ghost shows “Draft - Saved” where the Worker shows “Draft”. The Worker also shows a discussion area below the article. The captures do not establish equivalent discussion settings.

The first 23 comparisons varied blank, omitted, null and partial fields, external and local references, link forms, widths, styled captions, line breaks and quoted attributes between two paragraphs. After the initial fix the image node, web HTML, excerpt, plaintext, email card and email body text agreed on those cases. A separate reviewer tried 36 cases and found additional differences.

- Relative sources and zero or numeric-string dimensions returned 422. A version or fragment on an upload dropped its responsive candidates. Preserve the submitted Lexical values. On web reads use the local path to identify uploaded content and retain the suffix on each candidate.
- Newsletter text included the mail scheme or a hash-only link, retained repeated spaces and lost breaks from blank linked captions. The corrected [text extraction](../../apps/worker/src/posts/plaintext.ts) preserves the link and caption boundaries. [Image tests](../../apps/worker/test/image-html.test.ts) and [newsletter tests](../../apps/worker/test/newsletter.test.ts) exercise these cases.

All 36 pairs agreed on creation status, saved image fields, web HTML, plaintext, excerpt, free email article text and decoded email card attributes after correction. The comparisons normalize site origins and draft UUIDs and ignore inlined email styles, empty attribute syntax and equivalent character entities. For example the Worker and Ghost encode angle brackets differently inside double-quoted newsletter attributes. No inbox or complete email layout comparison was made.

## Reproduce

Use the [pinned reference](../../docs/reference.md) and [workspace](../../docs/workspace.md) setup. The tests create disposable publications. Changed mode alters only copies of the post and page image type, the newsletter image URL and the published caption. Expect four failed assertions per site. Normal mode restores the observations. The local editor captures are in `packages/parity/test-results/mobiledoc-images-editor/`.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/mobiledoc-images.test.ts test/mobiledoc-images-editor.test.ts --testTimeout=240000 --mode changed
  PARITY_WORKER=$target pnpm parity test/mobiledoc-images.test.ts test/mobiledoc-images-editor.test.ts --testTimeout=240000
  PARITY_WORKER=$target pnpm parity test/mobiledoc.test.ts test/mobiledoc-editor.test.ts test/mobiledoc-cards.test.ts test/mobiledoc-cards-editor.test.ts test/unchanged-draft.test.ts test/stored-rendering.test.ts test/admin-client-input.test.ts test/image.test.ts test/image-variants.test.ts test/responsive-images.test.ts test/feature-images.test.ts test/rich-cards.test.ts test/pages.test.ts test/newsletter-cards.test.ts test/newsletter-preview.test.ts test/newsletter-delivery.test.ts test/restricted.test.ts test/large-draft.test.ts test/media-cards.test.ts --testTimeout=420000 --reporter=verbose
done
pnpm --filter @ghostflare/database exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
node migration/audit/content.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

## Verification

Both sites detected all four deliberate differences. The restored API and editor checks passed, as did 19 earlier shared cases per site. The Worker alone runs the extra newsletter retry case, which also passed. All 25 printed content audit values matched, including paragraph creation.

Five D1 tests exceeded the default five seconds while the comparison suites were running. The three affected files passed all 30 tests unchanged with a longer timeout. The full serial rerun passed all 172 D1 tests. The 70 Worker tests, offline frozen install, build, typecheck, lint and formatting passed. The build retained the existing Vite chunk warning.

Inventory and manifest verification, 89 migration tests and the release index passed. The [remediation checks](../audit/remediation.test.mjs) separately verify nine operations in five groups and two comparison files for #74. The original audit still covers 37 scenarios, 359 operations and 66 comparison files.

## Limits

G03b remains open for other card families and existing legacy rows. The direct card checks add evidence for formatted captions under [G04e](../gaps.md#g04). Feature image selection, feed output and stored legacy card reads remain separate. The desktop comparison leaves mobile and focused editing, adjacent images and full-width captions unchecked. The tests do not establish actual external image availability, other newsletter audiences or hosted behavior. No release decision or exception changed.

# G03b · Local file cards on direct Admin writes

24 December 2026 · [#77](https://github.com/lukonik/ghostflare/issues/77) · [Audit proposal](../audit/follow-ups.md#g03--editing-and-conversion) · [Gap register](../gaps.md#g03)

An integration or staff member can submit a Mobiledoc file to a new publication. The author needs to keep editing its labels. Readers download the file from the article. The default free newsletter links back to the post. [Stories 7–11, 13, 15, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0003](../../docs/adr/0003-target-cloudflare-workers.md), [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md), [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) require those operations. The fixtures use local uploads on disposable publications. They need no publication import or external mail.

## How the card reaches a reader

- The [post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L775-L853) converts changed Mobiledoc and clears it. The [converter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-converters/src/mobiledoc-to-lexical.ts#L407-L435) retains the file payload. [FileNode](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/file/FileNode.ts#L6-L12) marks the source as a URL. The [model transforms](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L206-L275) process Lexical and web HTML.
- The [Worker save](../../apps/worker/src/posts/admin.ts) compares the revision and submitted body before [resolving site paths](../../apps/worker/src/posts/card-html.ts). The [media renderer](../../apps/worker/src/posts/media-cards.ts) validates the resulting [local file URL](../../apps/worker/src/media/assets.ts) and supplies defaults for the view. The saved document retains omitted and null fields. The [editor controls](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/nodes/FileNodeComponent.tsx#L63-L145) and [editor fixtures](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/test/e2e/cards/file-card.test.ts#L15-L58) informed the [Koenig comparison](../../packages/parity/test/mobiledoc-files-editor.test.ts).
- The [renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/file/file-renderer.ts#L19-L104) and [tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/renderers/file-renderer.test.ts#L23-L173) distinguish the web download from the newsletter table. [getEmailMediaHref](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L99-L117) selects the post URL for an unrestricted web card. The [default design](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-templates/partials/styles.hbs#L747-L819) styles the links, metadata and thumbnail. The Worker [filters the article](../../apps/worker/src/posts/email.ts) and [preserves the table line breaks](../../apps/worker/src/posts/plaintext.ts) when reading the links for the free preheader and message.

## Paired results

The [API comparison](../../packages/parity/test/mobiledoc-files.test.ts) and editor scenario passed on Ghost 6.85.0. On the [original Worker](https://github.com/lukonik/ghostflare/tree/c8d37ef2885aecba77183cc6ef98a3c4218c9779), the API comparison reported five newsletter failures and a refused integration edit. The Owner's site path returned 422 before Koenig could open the draft. Two [newsletter tests](../../apps/worker/test/newsletter.test.ts) also failed before correction.

| Operation | Ghost 6.85.0 | Corrected Worker |
| --- | --- | --- |
| Upload the timetable and create a 0.3.1 post and page with its absolute URL | 201, null Mobiledoc, editable file, title, caption, filename and byte count. Web markup carries a download link and the card contributes to plaintext and excerpt | Same fields and web card on both resources |
| Rename each draft, then read again | Body and download preserved | Same saved Lexical and HTML across the edit |
| Replace the body through the unchanged Admin integration client with 0.3.2 cards | The blank source stays in Lexical and renders nothing. The second source expands from a site path to an absolute link. Omitted labels remain absent | Same response and fresh staff read |
| Send a stale revision and then reference a missing card | 409 identifies the changed Lexical field and server timestamp. 422 identifies invalid Mobiledoc. Both leave the winning revision intact | Same errors and subsequent title, status, document, rendered fields and timestamp |
| Check the draft UUID preview, then public and keyed slugs before and after publication | 200 preview, 404 draft slugs, 200 published slugs. Public responses omit editable formats. The download returns all 24 bytes | Same on posts and pages. The upload itself remains public to anyone with its URL |
| Preview the default free post newsletter | Four links with both labels, two with neither. All point to the UUID preview on a draft and the slug after publication. Metadata shows the name, bullet and size. The icon is 24px with labels and 20px without them | Same table width, padding, radius, thumbnail fill, links, free preheader and file text. No direct file URL in the message |
| Submit direct Lexical with a null source, a doubled slash in the second path and null label and size fields | One visible download. The site path is normalized, nulls survive in Lexical and the web size reads `0 Byte` | Same |
| Owner changes title and caption in Koenig, saves, reloads and publishes | Both paragraphs and the original upload survive. The browser downloads the original filename and bytes | Same edited document, web link and download |

## Independent review

The reviewer checked the code, initial failures and 24 exploratory draft pairs. These varied absolute and relative paths, a parent segment, blank sources, missing and null fields, adjacent files, encoded text, optional labels and surrounding paragraphs. The sites agreed on status, saved file fields, web card structure apart from the SVG internals, plaintext, excerpt and free preview links and preheaders. The comparison accounted for each publication's origin and generated UUIDs and decoded HTML entities in the preheader. In the adjacent case both sites cut the preheader at exactly 500 characters of their own article text. The longer local origin used three more characters before the last link.

The web icon uses different SVG primitives. The comparison checks its accessible title, the card fields and the actual download. The reviewer found no file-card blocker. The Worker-only newsletter tests exercise an encoded title, literal markup in a caption, size rounding, audience filtering and rejection of unrelated assets.

The visual reviewer compared the reopened 1280 × 720 editor and published Source captures at a 1280 × 800 viewport. Card dimensions, text, metadata, icon and spacing agree closely. The Worker editor card appears about one pixel higher and its caption slightly wider. Ghost shows an Add feature image control that the Worker capture omits. The Publish action was initially gray in the Ghost capture. Both final captures show green Publish text and both actions succeeded. A discussion section on the Worker shifts the subscription area and footer. Discussion settings and loading state were not independently reconciled.

### G08b · Paid preheaders

[Ghost's preheader selection](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1256) can use stored web plaintext for a paid reader with full access when there is no custom excerpt or restricted card. The [Worker](../../apps/worker/src/posts/email.ts) derives the fallback from the filtered newsletter. This is a source observation. Compare both audiences and a restricted card under [G08b](../gaps.md#g08) before changing that behavior. The paired newsletter checks here cover the free preview only.

## Reproduce

Follow the [workspace](../../docs/workspace.md) and [reference](../../docs/reference.md) instructions. The API test blocks network requests while inspecting rendered HTML. It trims indentation around the newsletter icon when reading its link text. Changed mode alters copies of the two saved source URLs, the published newsletter link and the published download link’s `href`. Run the normal comparisons again to restore the observations. Desktop captures stay under `packages/parity/test-results/mobiledoc-files-editor/`.

```sh
pnpm install --frozen-lockfile
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/mobiledoc-files.test.ts test/mobiledoc-files-editor.test.ts --testTimeout=420000 --mode changed
  PARITY_WORKER=$target pnpm parity test/mobiledoc-files.test.ts test/mobiledoc-files-editor.test.ts --testTimeout=420000
  PARITY_WORKER=$target pnpm parity test/mobiledoc.test.ts test/mobiledoc-editor.test.ts test/mobiledoc-buttons.test.ts test/mobiledoc-buttons-editor.test.ts test/mobiledoc-images.test.ts test/mobiledoc-callouts.test.ts test/mobiledoc-cards.test.ts test/file-card-layout.test.ts test/media-api.test.ts test/media-cards.test.ts test/media-selection.test.ts test/newsletter-cards.test.ts test/newsletter-preview.test.ts test/newsletter-analytics.test.ts test/rich-card-api.test.ts test/pages.test.ts test/stored-rendering.test.ts test/unchanged-draft.test.ts test/admin-client-input.test.ts test/restricted.test.ts --testTimeout=420000 --reporter=verbose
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

## Verification and limits

Both sites caught all four deliberate changes and passed both restored comparisons. All 25 content observations agreed. The pinned reference passed the smoke check and shut down. Frozen install, build, typecheck, lint and formatting passed with the existing Vite size warning. The local suites passed 172 D1 tests, 79 Worker tests and 104 migration tests. Inventory, manifest regeneration, verification and the release index passed. The 37 historical scenarios still cover 359 operations in 66 files. Remediation adds 176 operations in 50 files.

### Earlier newsletter check

The 20 earlier shared cases listed above passed on both sites. An additional [delivery scenario](../../packages/parity/test/newsletter-delivery.test.ts) and its Worker-only retry control passed on the Worker. Ghost skipped that control. Its shared scenario stopped at the subscriber count before confirmation. The dialog showed “all subscribers” while the test expected two. [Ghost renders the button while loading the count](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/components/confirm-step.tsx#L52-L60) and [omits the number until it arrives](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/publish/publish-copy.ts#L53-L63). Independent review confirmed that waiting for the same two-subscriber text preserves the assertion and the subsequent checks.

Automatic review declined a full Ghost rerun because it would submit messages to the loopback provider. To isolate the failing step, a disposable draft used the same two newsletters and four synthetic members with browser writes blocked after setup. Three fresh Ghost views immediately showed two. Delaying the selected newsletter’s member lookup by 1.5 seconds reproduced the missing number. The revised assertion then passed. The draft revision stayed unchanged and Ghost recorded zero emails and zero bulk requests. With delivery disabled, the Worker omits the send option. Its audience preview also reached two after the same delay. Neither mailbox changed. These checks stop before confirmation. The full Ghost delivery and retry flow was not rechecked here.

### Remaining scope

These checks leave remote files, stored legacy rows, other card families, restricted web cards, custom newsletter designs, paid preheaders, inbox rendering and hosted behavior open. The new editor comparison covers desktop editing of a post. See [#59](G04d.md) for the separate mobile web measurements. No exception or whole-group completion is proposed.

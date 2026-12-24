# G03b · Legacy button destinations

24 December 2026 · [#76](https://github.com/lukonik/ghostflare/issues/76) · [Audit proposal](../audit/follow-ups.md#g03--editing-and-conversion) · [Gap register](../gaps.md#g03)

An Admin client can send a Mobiledoc button to a new publication. The author can then change its label or alignment in Koenig without losing the destination. [Stories 7, 9–11, 13, 15, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md), [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) cover these writes, previews and reader views. This extends [#24](../../packages/parity/test/rich-card-api.test.ts) and the [five differing web bodies from #75](G03b-callouts.md#button-links). No publication import or mail delivery is needed.

## How Ghost handles a button

- The [post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L775-L853) converts changed Mobiledoc, clears it and renders Lexical. The [converter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-converters/src/mobiledoc-to-lexical.ts#L407-L435) preserves the button payload. The [button node](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/button/ButtonNode.ts#L5-L17) marks its destination as a URL. The [storage transforms](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L206-L275) process the document and HTML separately.
- The [Worker save](../../apps/worker/src/posts/admin.ts) compares the submitted body before [expanding URLs](../../apps/worker/src/posts/card-html.ts). This distinguishes a repeat of the saved document from resubmission of a site path. Web rendering escapes the original attribute before expanding it. A literal double quote in a site path becomes `&quot;` in web HTML and `%22` in stored Lexical. Document-relative links stay relative in both.
- The [web and email examples](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/renderers/button-renderer.test.ts#L26-L117) exercise empty destinations, default text and the two wrappers. The [email helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/render-helpers/email-button.ts#L43-L64) uses [strict entity decoding](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/escape-html.ts#L1-L17). The [Worker renderer](../../apps/worker/src/posts/lexical.ts) checks both destinations before accepting the card. It uses the already locked `entities` 6.0.1 as a direct dependency.
- The [preheader](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1256) describes the filtered article. The [Worker preview](../../apps/worker/src/posts/email.ts) derives it before resolving the remaining document-relative button links against the post. The [button table](../../apps/worker/src/posts/email-cards.ts) uses the [default newsletter styles](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/lib/email-rendering/partials/card-styles.hbs#L747-L785).
- The [editor controls](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/nodes/ButtonNodeComponent.tsx#L25-L45) update the label, destination and alignment independently. The [pinned editor scenarios](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/test/e2e/cards/button-card.test.ts#L19-L88) informed the [Koenig comparison](../../packages/parity/test/mobiledoc-buttons-editor.test.ts).

## Paired results

The initial [API comparison](../../packages/parity/test/mobiledoc-buttons.test.ts) passed on Ghost 6.85.0. The [original Worker](https://github.com/lukonik/ghostflare/tree/84a20470caf3b28296f40eab0a56604083cb5c4d) failed 26 assertions. The saved and rendered URLs were relative, the newsletter reused the web layout and the direct Lexical control returned 422. The editor test failed at the first saved URL. The following checks use each publication's own origin and generated IDs. The newsletter inspection blocks network requests.

| Action | Ghost 6.85.0 | Corrected Worker |
| --- | --- | --- |
| Staff create post and page drafts with a single 0.3.1 button for `/times/`, rename and reread | 201 then 200, null Mobiledoc and absolute destination in Lexical and HTML. The unspecified alignment stays absent in Lexical. Web and email center the button | Same on both resources and in the free post preview |
| Seed an earlier web body, repeat the saved Lexical, then submit the original relative path | Exact repeat preserves the earlier HTML and timestamp. Resubmitting Mobiledoc on the post and relative Lexical on the page regenerates the button | Same in the response and fresh read |
| Integration replaces the body with 0.3.2 cards beside a callout | Left button retains query, fragment and label. The path loses the doubled slash. The blank URL stays in Lexical and renders nothing. An external button with no label displays Button Title | Same through the unchanged Admin client and a new staff read |
| Try stale and malformed replacements | 409 with the changed Lexical field and server timestamp, then 422 for an absent card. Neither changes the winner | Same status, error details and preserved title, body, status and revision |
| Check free UUID previews, anonymous Source and keyed Content before and after staff publication | 200 preview. Draft slugs give 404. Published slugs give 200. Only the external link gains the site referral. Content omits editable formats | Same raw links, visible labels, HTML and Content text for posts and pages |
| Preview as a free subscriber | The original centered button is 44px high in a 71px wrapper. Replacement buttons use left and center tables with pink fill, white text and a 6px radius. Each starts a new text block | Same dimensions, alignment, padding, colors, link targets, preheader and plain article |
| Submit direct Lexical with nulls, a site path with spaces and a right-aligned document-relative link | Defaults apply on render. Null destination disappears. The preheader uses `desk/` and the message links to the draft's UUID path followed by `desk/` | Same document, rendered markup, text and free preview |
| Combine repeated slashes with a parent segment, a site query, encoded entities and a quoted path | `/abc//../route` becomes `/route`. A bare origin gains a slash before a query. Email decodes complete entities once and folds the extra newline in the label | Same saved links, quoted web attribute and newsletter destinations and text |
| Owner edits a converted button, saves, reopens and publishes | The label becomes Times & fares, alignment moves left, the absolute link remains and both paragraphs survive | Same Lexical fields, rendered body and published raw destination |

## Independent review

In a separate local probe, 32 exploratory drafts varied destinations, labels, alignment, missing and null values, special characters, adjacent buttons, callouts and direct Lexical. The original Worker differed on 29, including four refusals. After correction all 32 matched on status, saved button fields, web HTML, plaintext, excerpt, free preview status, preheader, link attributes and labels, and the plain article between the fixture paragraphs. Comparisons replaced generated origins and UUIDs with common markers.

The reviewer independently exercised another 55 drafts and eight earlier web bodies. The commands below run the durable regression checks, including examples from these probes. Thirteen draft pairs initially differed, including a 72.80px newsletter wrapper and 45.80px button. Three earlier bodies failed to refresh when the submitted relative path resolved to the existing absolute destination. The expanded API checks passed on Ghost and failed nine assertions on the first Worker revision. After correction all eight earlier bodies and all three retry checks agreed. The reviewer verified the center button's computed styles, including the 71px and 44px heights. All 55 drafts agreed on Admin fields, status and preheader. The one remaining newsletter difference is recorded below.

The independent visual reviewer found matching left alignment, label, typography and paragraphs in the reopened 1280 × 720 editor. The Worker button sits about one pixel higher and the toolbar spacing and colors differ slightly. The 1280 × 800 published pairs agree on button placement, size and surrounding content. In the final pair Ghost's article and navigation text looked slightly narrower. A discussion section on the Worker shifts the subscription area and footer. Font and discussion settings were not independently reconciled.

### G03h · Ambiguous query separators

The reviewer submitted a 0.3.1 Mobiledoc post with a button for `/tidal/?boat=1&copy-id=1` and read `email_previews/posts/{id}/?member_status=free`. The preheaders agree. Ghost's free newsletter link and plaintext contain `©-id=1` in place of the second parameter. The Worker retains `&copy-id=1`. This extends the [#24 public link observation](../../packages/parity/test/rich-card-api.test.ts) to the newsletter viewer. Separate [Worker-only tests](../../apps/worker/test/newsletter.test.ts) distinguish this literal separator from a complete entity and verify validation of the decoded destination. The compatibility decision stays open under [G03h](../gaps.md#g03). No exception is approved.

## Reproduce

Follow the [workspace](../../docs/workspace.md) and [reference](../../docs/reference.md) instructions. Each scenario creates a disposable publication with synthetic data. Changed mode alters copies of the saved post and page links, newsletter alignment and published destination. Expect four failures on each target. Normal mode restores the checks. The local editor and Source captures are under `packages/parity/test-results/mobiledoc-buttons-editor/`.

```sh
pnpm install --frozen-lockfile
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/mobiledoc-buttons.test.ts test/mobiledoc-buttons-editor.test.ts --testTimeout=240000 --mode changed
  PARITY_WORKER=$target pnpm parity test/mobiledoc-buttons.test.ts test/mobiledoc-buttons-editor.test.ts --testTimeout=240000
  PARITY_WORKER=$target pnpm parity test/mobiledoc.test.ts test/mobiledoc-editor.test.ts test/mobiledoc-cards.test.ts test/mobiledoc-cards-editor.test.ts test/mobiledoc-images.test.ts test/mobiledoc-images-editor.test.ts test/mobiledoc-callouts.test.ts test/mobiledoc-callouts-editor.test.ts test/unchanged-draft.test.ts test/stored-rendering.test.ts test/admin-client-input.test.ts test/rich-cards.test.ts test/rich-card-api.test.ts test/pages.test.ts test/newsletter-cards.test.ts test/newsletter-preview.test.ts test/newsletter-delivery.test.ts test/restricted.test.ts test/large-draft.test.ts test/nested-list-api.test.ts test/paragraph-api.test.ts test/tier-access.test.ts test/tier-admin.test.ts --testTimeout=420000 --reporter=verbose
done
pnpm --filter @ghostflare/database exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
node migration/audit/content.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

## Verification and limits

Both publications detected all four deliberate changes and passed both restored comparisons. Both passed the 24 shared regression cases. Ghost skipped the Worker controls for newsletter retries and tier grants, which both passed on the Worker. All 25 content observations agreed. The local suites passed 172 D1 tests and 77 Worker tests.

Reference pin verification, smoke test and shutdown passed. The offline install needed a registry metadata refresh for an existing Vite plugin. The frozen install and its offline repeat then passed with unchanged policy. Build, typecheck, lint and formatting passed. Vite retained its existing chunk size warning. Inventory, manifest regeneration and verification, 99 migration tests and the release index passed. The nine new operations across five groups and two new comparison files bring remediation to 167 operations and 48 files. The original 37 scenarios, 359 operations and 66 files remain intact.

These checks cover local post and page writes, desktop editing of a post and the default free newsletter preview. They leave mobile and focused editing, other audiences, custom newsletter designs, delivered mail and hosted behavior unchecked. Other card families and existing legacy rows remain open. This batch assumes no publication import, completes no entire group and grants no exception.

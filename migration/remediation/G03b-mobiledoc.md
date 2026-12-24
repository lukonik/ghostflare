# G03b · Convert Mobiledoc on direct Admin writes

24 December 2026 · [#71](https://github.com/lukonik/ghostflare/issues/71) · [Audit proposal](../audit/follow-ups.md#g03--editing-and-conversion) · [G03](../gaps.md#g03)

An integration can send a legacy document to a new publication. The [original Worker](https://github.com/lukonik/ghostflare/blob/0ec05a384c58da77b69f7cb906e6b41107b019d1/apps/worker/src/posts/admin.ts#L308) rejected every nonempty Mobiledoc string. Ghost 6.85.0 saved the same empty draft and marked paragraph with 201. Both the API and editor comparisons reproduced the 422 before the fix.

[Stories 7, 9–11, 13, 15, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) require compatible writes, an editable draft and matching web and preview output. These are new writes to disposable publications. Publication import remains [out of scope](../../docs/specs/ghostflare-migration.md#out-of-scope).

## Source and implementation

Ghost validates the [schema](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/admin-api-schema/src/schemas/pages.json#L19) and refuses [two editable sources](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/validators/input/pages.js#L49). The [post](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/input/posts.js#L193) and [page](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/input/pages.js#L143) serializers can replace a placeholder with Lexical derived from HTML. [Post.onSaving](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L762-L852) resolves the changed source, converts Mobiledoc and clears the legacy field before rendering. See the upstream [post creation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/posts.test.ts#L354) and [page conversion](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/pages.test.js#L301) cases.

The [Worker](../../apps/worker/src/posts/admin.ts) follows that order and stores a single editable body. It reuses [the pinned converter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-converters/src/mobiledoc-to-lexical.ts#L140) from `@tryghost/kg-converters` 1.2.12. The [rendering adapter](../../apps/worker/src/posts/lexical.ts) supplies the blank document for absent or empty sections. The [validator](../../apps/worker/src/posts/post-validation.ts) keeps schema failures, conversion errors and invalid Lexical distinct. No storage migration is needed.

## Expected and observed

The [shared HTTP comparison](../../packages/parity/test/mobiledoc.test.ts) requests `formats=mobiledoc,lexical,html,plaintext` and compares the serialized Lexical exactly. An Owner writes posts and pages. The unchanged Admin client replaces the post body as an integration.

| Action | Ghost 6.85.0 | Corrected Worker |
| --- | --- | --- |
| Create an empty draft, rename and reopen | Empty sections give one paragraph with null direction. An explicit empty paragraph has direction `ltr`. Both have a null root direction, null HTML and excerpt, omitted plaintext and null Mobiledoc | Same on both resources |
| Create a marked paragraph, rename and reopen | The two text leaves retain formats 0 and 1. The HTML includes the bold word. Plaintext and excerpt omit markup | Same, including byte-for-byte Lexical |
| Replace saved Lexical with Mobiledoc | The new paragraph replaces the old one. The UUID web preview and free post email show the new emphasis and the email text contains the revised sentence | Same through staff and integration writes |
| Retry an unchanged conversion with an old timestamp | 200 with the winning revision, including when the client returns the generated HTML | Same. A different body returns 409 with `lexical` in `changedFields` |
| Send malformed JSON, invalid sections, conflicting documents or an image-only section that converts to an empty root | 422. The errors distinguish the JSON field, converter, conflicting sources and empty Lexical. The revision and body survive | Same on both resources, including the stale empty-root case |
| Read as an anonymous visitor and keyed client | The slug routes give 404 before publication. After publication both show the revised paragraph. Content omits both editable formats | Same on Source and the Content API |
| Send direct Lexical, then clear with empty sections | The replacement is editable. Clearing stores one blank paragraph and removes web output | Same on both resources |

## Independent review

The reviewer identified two retry errors. A stale repeat with generated HTML returned 409. A nonempty Mobiledoc containing only an unused image section produced an empty Lexical root. Its error lacked the empty-state detail, and a stale request returned 409. Both now follow Ghost, which validates the empty conversion before reporting a revision collision.

The reviewer also identified two omitted [format bits](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-lexical-html-renderer/test/text-formats.test.ts#L30-L38). Subscript and superscript now survive conversion and render as `sub` and `sup`. A final review caught premature rejection of an empty Lexical placeholder with `source=html`. Both sites accept a valid JSON placeholder with nonempty HTML and reject malformed JSON. When HTML and Mobiledoc are supplied together, a changed conversion of the HTML wins. Repeating that same HTML on the next write lets the changed Mobiledoc win.

The [editor comparison](../../packages/parity/test/mobiledoc-editor.test.ts) starts from a Mobiledoc paragraph and appends “Bring a lantern.” after the unmarked final text. The Owner saves, reloads and publishes. Independent visual review of two 1280 × 800 pairs confirmed the same nine words, bold “ferry” and paragraph placement in the editor and on Source. Ghost shows a feature image row where the Worker leaves space. Below the article, Ghost shows a subscription form and the Worker shows discussion and signup. The captures establish neither mobile behavior nor keyboard focus. The automation checks focus and the insertion point before typing.

## Supplemental HTTP checks

The reviewer independently compared the 194 pairs below. Each set used a new pair of publications. For each resource, create separate drafts for POST cases and start the PUT sequence with one blank draft. Use the last accepted revision unless testing a stale timestamp. Compare status and the presence and values of Lexical, Mobiledoc, HTML, plaintext and excerpt. For refusals compare the error fields apart from generated error IDs and the publication-specific server timestamp. The shared test checks that timestamp against the saved revision.

| Requests | Inputs on each resource | Before correction | Final result |
| --- | --- | --- | --- |
| 82 | 19 creates and 19 edits with missing sections, empty sections, empty paragraph, plain and marked paragraphs, heading, list, quote, malformed JSON, invalid sections, bad markup reference, JSON null, null field, empty string, conflicting sources, explicit null Lexical, HTML alongside Mobiledoc and two `source=html` cases with and without HTML. Three more edits used stale changed, invalid and null documents | 74 responses differed at `0ec05a3`, including differences carried through from earlier refused writes | All matched |
| 32 | 16 edits covering stale identical, null and omitted documents, repeated mixed HTML, empty HTML, missing markers, null sections, incorrect field types and clearing | Additional controls on the first correction | All matched |
| 26 | 13 edits with returned or changed HTML, stale changes, omitted image and unknown sections, empty string and repeated HTML conversions | 12 differences during review | All matched |
| 22 | 11 edits using strong, b, em, i, s, u, code, sub, sup, a soft return and combined sub and sup | Six rejected edits during review | All matched |
| 32 | Eight creates and eight edits with `source=html`. Try a JSON placeholder, malformed JSON, an empty root, invalid Mobiledoc, both documents, a placeholder without HTML, Mobiledoc with null Lexical and Lexical alone | 11 differences during review, including effects of earlier failures | All matched |

## Reproduce

Use the [reference setup](../../docs/reference.md) and [workspace checks](../../docs/workspace.md). The tests own their local publications. In changed mode the HTTP test clears the bold bit in a copy of each reopened response. The editor test removes the bold markup from a copy of the public paragraph. Expect three assertion failures per site. Normal runs restore both comparisons and save local screenshots in `packages/parity/test-results/mobiledoc-editor/`.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/mobiledoc.test.ts test/mobiledoc-editor.test.ts --testTimeout=420000 --mode changed
  PARITY_WORKER=$target pnpm parity test/mobiledoc.test.ts test/mobiledoc-editor.test.ts --testTimeout=420000
  PARITY_WORKER=$target pnpm parity test/admin-client.test.ts test/admin-client-input.test.ts test/admin-client-errors.test.ts test/draft.test.ts test/pages-api.test.ts test/pages-source.test.ts test/pages.test.ts test/rich-card-api.test.ts test/nested-list-api.test.ts test/paragraph-api.test.ts test/newsletter-preview.test.ts test/newsletter-cards.test.ts test/newsletter-rollback.test.ts test/publication-webhooks.test.ts test/restricted.test.ts test/large-draft.test.ts test/scheduling-api.test.ts test/stored-rendering.test.ts test/stored-rendering-editor.test.ts --testTimeout=420000
done
node migration/audit/content.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

## Limits

The earlier [stored HTML results](G03b-stored-rendering.md) remain separate. Older card families, their wrappers and media, pre-existing legacy database rows and broader nested formatting still need review. G03h tracks the separate JSON whitespace difference. These checks cover one free email preview and local persistence. They establish no result for other audiences, real delivery or hosted D1. No exception or release decision was made.

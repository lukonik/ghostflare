# G03d · Blank and nested paragraphs

24 December 2026 · [#68](https://github.com/lukonik/ghostflare/issues/68) · [Audit proposal](../audit/follow-ups.md#g03--editing-and-conversion) · [G03](../gaps.md#g03)

**Required for staff, integrations and readers.** [Stories 7, 9, 10, 12, 13, 15, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md), [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) require editable drafts, compatible API output and the correct article for each audience. This follows #11, #24 and #41 and extends the [heading](G03d.md), [list](G03d-lists.md) and [alignment](G03d-alignment.md) comparisons.

## Two input paths

- **Direct Admin writes.** The pinned [post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L823) renders changed Lexical. [The converter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-lexical-html-renderer/src/convert-to-html-string.ts#L23) drops one final paragraph if its trimmed text is empty. Its `exportChildren` descends into nested elements inside the [outer paragraph](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-lexical-html-renderer/src/transformers/element/paragraph.ts). [Renderer tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-lexical-html-renderer/test/render.test.ts#L31) cover the empty text leaf and single line break. The [Worker](../../apps/worker/src/posts/lexical.ts) validates descendants even when it omits the paragraph. It keeps the submitted JSON intact.
- **Koenig paste.** The [behavior plugin](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/plugins/KoenigBehaviourPlugin.tsx#L1654) registers [denestTransform](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-transforms/src/transforms/denest.ts#L68). It moves a nested paragraph to the top level between the surrounding text runs. The [browser comparison](../../packages/parity/test/paragraph-editor.test.ts) combines the [nested fixture](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-transforms/test/kg-default-transforms.test.ts#L12) with [Koenig's serialized paste](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/test/e2e/paste-behaviour.test.ts#L137). This avoids the HTML parser closing the outer paragraph first. Both editors already handled the fixture correctly.
- **Output.** [Ghost's serializers](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/utils/extra-attrs.js#L41) derive excerpts from plaintext. [Access filtering](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js#L82) recalculates text for a restricted reader. The [email renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L570) uses the same document with an email target. The Worker now preserves the boundaries of rendered paragraphs in [API and email text](../../apps/worker/src/posts/plaintext.ts).

## Expected and observed

The [API comparison](../../packages/parity/test/paragraph-api.test.ts) passed on Ghost 6.85.0 and failed on [f589c18](https://github.com/lukonik/ghostflare/commit/f589c18563bad52d163a7e7e444cfa003c139f47). The Worker returned `<p></p>` for a single empty leaf, rendered a final break as `<p><br></p>`, collapsed internal blank lines and rejected the integration's nested edit. Four new [unit tests](../../apps/worker/test/paragraphs.test.ts) failed before the fix. A diagnostic with 28 documents each for posts and pages found differences in 49 of 56 cases. All 56 matched on rerun for creation status, Lexical retention, Admin HTML and plaintext, Content detail and browse HTML, plaintext and excerpts.

| Operation | Ghost 6.85.0 | Corrected Worker |
| --- | --- | --- |
| Owner creates and reopens a draft with a single empty text leaf, then publishes | 201 then 200. Original Lexical, null HTML and excerpt, absent plaintext. Source has an empty body | Same on posts and pages, including keyed slug and browse reads |
| Replace the body with a childless paragraph, spaces or a line break | All three leave the same empty output and keep distinct Lexical | Same after each edit |
| Save a leading blank, First, empty leaf, Last and two blanks | HTML keeps three blank paragraphs. Plaintext and excerpt have four newlines between the words and two after Last | Matches through Admin, Content, Source and the free post preview |
| Integration edits a live post and Owner edits a live page | One outer paragraph contains the nested bold word. A stale replacement returns 409 with UPDATE_COLLISION and leaves the saved revision intact | Same HTML, original nested JSON and timestamp after the conflict |
| Owner changes the article to members only with a blank paragraph above the divider | Anonymous detail and browse return `<p></p>` with empty plaintext and excerpt strings. Staff still see the private text | Same for both resources. The private text is absent from the keyed responses |
| Owner pastes nested text, saves, reopens and edits the last paragraph | Bold, italic and plain paragraphs follow the existing opening. Both saves return 200. The free preview includes the edit. Anonymous permalink and keyed lookup return 404 before publication | Same draft, preview, denials and published paragraphs at both Source widths |

## Independent review and limits

Code review found missing Admin excerpt assertions, whitespace in email text and an empty public excerpt that had become null. The expanded comparison passed on Ghost and failed on the intermediate Worker. Normalizing each line preserves explicit breaks. All 16 additional email cases now agree, including eight that differed on the first check. The preheader falls back to the title and a dash for an empty article. The test treats equivalent dash entities alike and ignores newsletter inline styles and whitespace between paragraph tags.

The visual reviewer compared the reopened editor, free preview and published article at 1280 × 800 and the article at 390 × 844. The text, marks, line positions and spacing matched. Ghost showed the audience selector and a transient save notification in preview. The Worker showed discussions where the Ghost capture showed the footer. External requests were blocked, so these images do not establish the cause. Mobile editing, focus appearance, other email audiences and inbox rendering remain unverified.

The tests use fresh publications. They do not establish how a status-only save treats HTML stored by an earlier Worker, or cover default Admin listings with unloaded bodies. Nested lists remain open under G03d. Broader paste, inline formatting and newsletter presentation remain under G03a, G03h and G08b. No exception was approved.

## Reproduce

Use the [pinned reference](../../docs/reference.md) and [workspace](../../docs/workspace.md). The altered runs should fail on the missing leading paragraph, changed nested text after a stale write and missing italic paragraph after paste. Restore normal mode for the passing comparisons. The browser saves local captures under `packages/parity/test-results/paragraph-editor/`.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/paragraph-api.test.ts test/paragraph-editor.test.ts --mode changed --testTimeout=420000
  PARITY_WORKER=$target pnpm parity test/paragraph-api.test.ts test/paragraph-editor.test.ts test/large-draft.test.ts --testTimeout=420000
  PARITY_WORKER=$target pnpm parity test/heading-api.test.ts test/heading-editor.test.ts test/list-api.test.ts test/list-editor.test.ts test/alignment-api.test.ts test/alignment-editor.test.ts test/draft.test.ts test/rich-card-api.test.ts test/admin-client.test.ts test/pages-api.test.ts test/newsletter-cards.test.ts test/newsletter-preview.test.ts test/restricted.test.ts test/content-client.test.ts test/listing-options.test.ts test/page-relations.test.ts --testTimeout=420000
done
node migration/audit/content.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

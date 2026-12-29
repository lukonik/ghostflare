# Importing a bold Google Docs phrase into a draft

[Phase 8.5 · #312](https://github.com/lukonik/ghostflare/issues/312) · 29 December 2026 · [G03a](../gaps.md#g03) · Stories 7, 9, 23 and 26 · Requires #20 and #41.

**Ghost accepts the rich HTML on create and update. The Worker rejects it without changing the collection or the existing draft.** This comparison leaves the rich import gap open.

## Source and observations

The [pinned fixture](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-html-to-lexical/test/sources/google-docs.test.ts#L14-L110) wraps a paragraph in a normal-weight element with a bold span. The [comparison](../../packages/parity/test/google-docs-source.test.ts) changes only the phrase to `Harbor &amp; ferry`. The [post](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/input/posts.js#L193-L208) and [page](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/input/pages.js#L146-L162) serializers use a [DOM conversion](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-html-to-lexical/src/html-to-lexical.ts). The [Worker converter](../../apps/worker/src/posts/lexical.ts) accepts plain paragraphs and the [Admin handler](../../apps/worker/src/posts/admin.ts) refuses this input before saving.

Use the same HTML on both publications with `source=html&formats=lexical,html`. Create a plain draft first. Submit the wrapped phrase as a new draft and separately update the plain one with its current revision. Send each rich request as a guest before the Owner.

| Request on both posts and pages | Ghost 6.85.0 | Original Worker |
| --- | --- | --- |
| Owner plain POST | 201, plain paragraph | Same |
| Guest rich POST and PUT | 403 NoPermissionError, no change | Same |
| Owner rich POST | 201, one additional draft | 422 ValidationError, same IDs and total |
| Owner rich PUT | 200, same ID and slug with new body | 422 ValidationError, identical prior record including revision |
| Public slug and anonymous Content API read | 404, no draft text | Same for the retained plain drafts |

Ghost returns one paragraph with an extended-text leaf containing `Harbor & ferry` and format 1. Its HTML is `<p><strong>Harbor &amp; ferry</strong></p>`. The reopened editor shows one bold phrase. Fresh Admin reads preserve the draft, revision and both formats. The Worker returns no success envelope. Reopening the update target shows its original plain paragraph with no strong text. Rich readback is unreachable there.

## Reproduce

Follow the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md) setup. Use disposable publications on free ports 28481 and 28482, synthetic Owner and guest contexts and loopback mail. Keep responses, credentials and captures private.

~~~powershell
Remove-Item Env:PARITY_TARGET,Env:PARITY_WORKER -ErrorAction SilentlyContinue
try {
  $test = 'test/google-docs-source.test.ts'
  pnpm parity $test --mode changed-entity
  pnpm parity $test --mode changed-bold
  pnpm parity $test
  pnpm parity test/admin-client-input.test.ts test/pages-source.test.ts
  pnpm build
  $env:PARITY_WORKER = '1'
  pnpm parity $test --mode strict
  pnpm parity $test --mode changed-refusal
  pnpm parity $test --mode changed-preservation
  pnpm parity $test
  pnpm parity test/admin-client-input.test.ts test/pages-source.test.ts
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

Strict mode requires both 201s and both 200s. The first two changed runs leave the entity encoded or remove the bold flag in a copied Ghost result. The Worker mutations replace the refusal type or change HTML in a copy of the saved record. Each must fail independently before restoration. The legacy Ghost controls used an isolated network and local forwarding for the pinned image. No application or assertion changed for that transport.

## Review and limits

Independent review matched the pinned wrapper, requests, denials, IDs and revision checks. An early hash-only transition showed the previous editor title. Opening each editor from a new blank document gives an independent read.

Review of eight private 1280 × 720 captures confirmed the plain three-word body on both targets. The Worker’s Saved indicator sits slightly farther left and its title is wider. The feature action is absent, tracked separately in [#306](https://github.com/lukonik/ghostflare/issues/306). All four Ghost rich views show two bold words and one ampersand. The repeated Worker plain capture shows the state after refusal. Both opens have behavioral checks. In the integrated Ghost capture for the newly imported post, only the Preview and Publish labels changed color. The title, decoded body and saved indicator matched. Stills cannot establish clickability, typing or request order.

The test adds no upstream example count. Clipboard paste, nested anchors, other markup, mobile behavior and the choice of a DOM adapter remain separate. No runtime change or exception.

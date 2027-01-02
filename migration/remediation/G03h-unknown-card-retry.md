# Retry a draft edit after losing the response

2 January 2027 · [#354](https://github.com/lukonik/ghostflare/issues/354) · [G03h](../gaps.md#g03) · Requires #24 and #76

**Ghost preserved the entire mixed document but rendered only the first button. The Worker rejected the whole edit.** Both sites accepted a supported manual correction.

## What the writer recovered

The [fixture](../../packages/parity/test/unknown-card-retry.test.ts) starts with two distinct buttons and puts an inert unknown card between them while changing the second label. It records the completed PUT privately and discards the reply. The writer reads the draft before repeating exactly the same request once with the original timestamp. Writes cross separate seconds to distinguish real revision changes.

| Step | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Create and reopen | 201 then 200, both original buttons and anchors | Same |
| First completed PUT | 200, revision advanced | 422 ValidationError without a code, original revision |
| Fresh GET before retry | Both buttons, opaque middle node and revised label in Lexical, first anchor only in HTML | Both original buttons and both original anchors |
| Same PUT at original timestamp | 200, saved revision unchanged, no collision | 422 again, original revision unchanged |
| Second GET | Same mixed document and first anchor only | Same original pair |
| Save both supported buttons with revised label at latest revision | 200, revision advanced, two anchors in order on reopen | Same |

The complete JSON and exact HTML checks distinguish an unrendered sibling from a dropped or duplicated edit. Anonymous slug and Content reads returned 404 without the tested draft markers throughout. See the [pinned renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-lexical-html-renderer/src/LexicalHTMLRenderer.ts), [update checks](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/base/plugins/events.js), [model tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/legacy/models/model-posts.test.js) and Worker [post validation](../../apps/worker/src/posts/post-validation.ts).

## Reproduce

Use disposable sites and [local fixtures](../../packages/parity/README.md). Leave PARITY_TARGET unset. Run with PARITY_WORKER unset on Ghost, then after `pnpm build` with PARITY_WORKER=1.

~~~sh
pnpm parity test/unknown-card-retry.test.ts --mode strict
pnpm parity test/unknown-card-retry.test.ts --mode changed-sibling
pnpm parity test/unknown-card-retry.test.ts --mode changed-result
pnpm parity test/unknown-card-retry.test.ts
pnpm parity test/rich-card-api.test.ts -t "Card defaults, empty output and failed edits preserve the saved document"
~~~

Strict Worker mode found seven differences across the two results, first revision advance and both reopened documents and renderings. Changing a copied sibling failed before retry. Substituting 204 failed the retry result independently. Both restored runs passed with the observed outcomes. The earlier trailing unknown case remains intact.

Independent review checked the discarded response, original timestamp, exact siblings and manual recovery. This tests a completed request with an unavailable reply. Actual network interruption, a different stale payload, automatic retry and editor behavior remain separate. Preserving an opaque node versus rejecting the edit still needs a decision.

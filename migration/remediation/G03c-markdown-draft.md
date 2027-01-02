# Markdown in a private draft

2 January 2027 · [#406](https://github.com/lukonik/ghostflare/issues/406) · [G03c](../gaps.md#g03) · Requires [#353](https://github.com/lukonik/ghostflare/issues/353), [#24](https://github.com/lukonik/ghostflare/issues/24), [#26](https://github.com/lukonik/ghostflare/issues/26)

**Ghost inserted, moved and removed the Markdown card. The Worker returned 422 on insertion and left the whole draft available for a supported edit.**

The [comparison](../../packages/parity/test/markdown-draft.test.ts) uses private Owner edits and independent reads like the [pinned post tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/posts.test.ts). The [Markdown node](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/markdown/MarkdownNode.ts) stores a version one string. Its [renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/markdown/markdown-renderer.ts) produces sibling elements. The [node tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/nodes/markdown.test.ts) cover serialization and heading IDs. The [Worker schema](../../apps/worker/src/posts/lexical.ts) accepts the divider but lacks a Markdown node.

## Saved blocks

Each site created a draft with distinct north and south paragraphs around a divider. Independent reads compared the ID, title, slug, draft state, full Lexical document, ordered HTML siblings and revision. Each successful edit advanced the last revision. Guest article reads returned 404 throughout.

| Operation | Ghost | Worker |
| --- | --- | --- |
| Create | 201, original divider | Same |
| Insert after divider | 200, heading with ID `ferry` and an emphasized Dawn paragraph | 422, one ValidationError |
| Change Dawn to Dusk and move before divider | 200, both rendered siblings moved | Unreachable |
| Remove card | 200, original block order | Unreachable |
| Recover after refusal | No refusal | 200, removed only the divider |

On refusal the reopened Lexical string, HTML and timestamp matched the original save exactly. Recovery used that timestamp. Strict mode recorded one status difference. The ordinary Worker run requires a refusal and successful recovery.

## Review and limits

One mutation changed a copy of the reopened card or inserted a fictitious card into the refused draft. A second swapped the first two siblings. Each failed only the ordered document assertion on both sites. Independent review checked the fresh reads and unreachable operations. [Toggle](G03c-toggle-draft.md), [unknown card recovery](../../packages/parity/test/unknown-card-retry.test.ts) and the selected rich defaults case remained separate controls. No public rendering, raw HTML, delivery, editor or runtime behavior changed.

## Reproduce

Reserve 28294–28295 for this comparison. Use a fresh isolated Ghost 6.85.0 site per run with `PARITY_TARGET` and `PARITY_WORKER` unset. Run from the repository root. Then build with `pnpm build`, set `PARITY_WORKER=1` and repeat on disposable local Workers. Keep captures, credentials and responses private.

~~~sh
pnpm parity test/markdown-draft.test.ts --mode strict
pnpm parity test/markdown-draft.test.ts --mode changed
pnpm parity test/markdown-draft.test.ts --mode changed-order
pnpm parity test/markdown-draft.test.ts
pnpm parity test/toggle-draft.test.ts
pnpm parity test/unknown-card-retry.test.ts
pnpm parity test/rich-card-api.test.ts -t "Card defaults"
~~~

# Change a formatted Toggle between draft paragraphs

2 January 2027 · [#353](https://github.com/lukonik/ghostflare/issues/353) · [G03c](../gaps.md#g03) · Requires #24 and #26

**Ghost saved, moved and removed the Toggle. The Worker refused the insertion and preserved the complete draft.** This comparison leaves runtime support open.

## Draft reads and writes

The [Admin comparison](../../packages/parity/test/toggle-draft.test.ts) uses the [pinned Toggle node](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/toggle/ToggleNode.ts), its [renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/toggle/toggle-renderer.ts) and [unit cases](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/test/unit/toggleCard.test.ts). The [Worker schema](../../apps/worker/src/posts/lexical.ts) has no equivalent supported node. On a disposable site the Owner created a private draft with distinct paragraphs either side of a divider. Both sites returned 201 and a fresh read returned 200. Each edit used the last read revision after waiting across a whole second. Requests disabled redirects.

| Step | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Insert a Toggle after the divider | 200, one closed Ferry card with bold Dawn | 422 with one ValidationError |
| Move the card before the divider and change the bold text | 200, one closed card with Dusk and no Dawn | Unreachable after refusal |
| Remove the card | 200, original ordered blocks and neither text | Unreachable after refusal |
| Supported edit after refusal | Unneeded | 200 removing the divider at the unchanged revision, preserving both paragraphs |

Every accepted edit advanced the revision. Independent GETs matched the saved Lexical, HTML, title, slug, status and timestamp. The refusal left the revision, JSON and HTML byte-for-byte unchanged. Anonymous article reads returned 404 throughout.

## Reproduce

Use the [local setup](../../packages/parity/README.md), Chrome and captured mail. Leave PARITY_TARGET unset. Use a disposable Ghost site first with PARITY_WORKER unset, then run `pnpm build` and repeat with PARITY_WORKER=1.

~~~sh
pnpm parity test/toggle-draft.test.ts --mode strict
pnpm parity test/toggle-draft.test.ts --mode changed
pnpm parity test/toggle-draft.test.ts --mode changed-order
pnpm parity test/toggle-draft.test.ts
pnpm parity test/rich-card-api.test.ts -t "Card defaults, empty output and failed edits preserve the saved document"
~~~

Strict mode required 200 on insertion and failed there only on the Worker. Normal mode checked the observed refusal and recovery. Removing the saved card from a copy on Ghost or inserting it into a copy on the Worker failed the reopened block check. Reversing the siblings failed the same check independently. Restoration passed.

Independent review checked the refusal, complete neighbors, recovery and separate HTML assertions. Keep the existing [card controls](../../packages/parity/test/rich-card-api.test.ts). Editor UI, publication, public rendering, email, preview and other cards still need separate evidence.

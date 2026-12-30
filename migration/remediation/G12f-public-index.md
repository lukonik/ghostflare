# G12f · Public llms.txt index and well-known alias

30 December 2026 · [#332](https://github.com/lukonik/ghostflare/issues/332) · [Audit proposal](../audit/follow-ups.md#g12--api-and-routing) · [G12](../gaps.md#g12)

**The Worker has no index on either path.** Its HTML 404 gives no evidence about how a future index would filter or format entries.

The [route handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/services/llms/handler.js), [index service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/services/llms/service.js) and [route tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-frontend/llms-routes.test.js) define the public comparison. The [paired test](../../packages/parity/test/public-llms-index.test.ts) removes sample content, checks the default setting and creates one published article and a separate unpublished draft. Independent anonymous reads use manual redirects.

## Expected and observed

| Check | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Default on the fresh public site | llms_enabled true | Field absent |
| /llms.txt and /.well-known/llms.txt, each twice | 200, UTF-8 plain text, public with a 3600-second maximum age | 404, UTF-8 HTML, private and no-store |
| Discovery and redirect | Link names the index and full export. No Location. | Neither Link nor Location |
| Entry | Exactly one published title, absolute .md destination and excerpt | No entry or index sections |

The alias agreed with the primary response, including repeat reads. On Ghost the exact body contained the publication heading, description, instructions, empty Pages, Posts and optional feed, sitemap and full-text links. Only the origin was normalized. No draft title, slug or paragraph appeared in any of the four responses per site. Before and after these checks the anonymous article returned 200 with its canonical link and the draft returned 404 without its paragraph.

## Reproduce and review

Use the [workspace](../../docs/workspace.md), [reference](../../docs/reference.md), Chrome and ports 28632–28633. Leave PARITY_TARGET unset. Run on Ghost first with PARITY_WORKER unset and the [isolated staff transport](G04e-local-feature-metadata.md#reproduce) on these ports. Check that the publication has no default route and verify teardown. Do not follow discovery links. Build with `pnpm build` and set PARITY_WORKER to 1 for the second run.

~~~sh
pnpm parity test/public-llms-index.test.ts --mode strict
pnpm parity test/public-llms-index.test.ts --mode changed
pnpm parity test/public-llms-index.test.ts --mode changed-entry
pnpm parity test/public-llms-index.test.ts
~~~

Strict mode exposes four Worker differences for the default, Markdown destination and the two route responses. Substituting 302 for the copied alias status failed only alias agreement. Changing the copied .md suffix on Ghost or replacing the Worker refusal with 200 failed only the corresponding entry or refusal assertion. Restored diagnostics passed on each target. Independent review checked anonymous reads, redirect handling, exact headers and body, repeated access and draft exclusion. No runtime change, exception or indexing notification. Keep the missing routes, private mode, full-text export, sitemap and notification behavior open.

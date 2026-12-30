# A legacy AMP suffix on a Content API page slug

30 December 2026 · [#337](https://github.com/lukonik/ghostflare/issues/337) · [G12h](../gaps.md#g12) · Stories 22, 23 and 26 · Requires #53 and #41

**Ghost redirects a keyed request to the mounted path. The Worker looks up a page named amp.** Both sites rejected anonymous requests before returning any redirect.

## Request and response

The [Content chain](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/api/endpoints/content/middleware.js#L18-L25) checks the key before [pretty URLs](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/shared/middleware/pretty-urls.js). The [AMP middleware](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/shared/middleware/redirect-amp-urls.ts) removes the suffix from the path it sees after mounting. The [Worker router](../../apps/worker/src/posts/content-api.ts) matches the page slug and checks authentication before reading it.

The [comparison](../../packages/parity/test/content-amp.test.ts) extends the [middleware test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/web/shared/middleware/redirect-amp-urls.test.ts) to both methods, two identities and an ordinary miss. Start with a fresh publication. For each path and method, alternate anonymous then keyed twice. Use the site’s own disposable key, fields id and slug, and a limit of one. Disable redirect following.

| GET and HEAD, twice each | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Anonymous, AMP or ordinary miss | 403 JSON, private and no-store | Same |
| Keyed, ordinary miss | 404 JSON, no-store | Same |
| Keyed, AMP | 301 plain text, public for 31,536,000 seconds | 404 JSON, no-store |
| Keyed AMP destination | Same origin, path `/pages/slug/`, search preserved byte for byte | No Location |

Ghost’s destination omitted the Content API prefix. The test checks both candidate paths as Booleans. The keyed missing-page GET cache directive includes max-age zero. HEAD has the private directive instead. All 16 responses on each site had Content-Version v6.85. All HEAD bodies were empty. No anonymous header value or body contained the key.

## Reproduce and review

Use the [workspace](../../docs/workspace.md) and [local reference](../../docs/reference.md). Leave PARITY_TARGET and PARITY_WORKER unset. Use disposable Ghost on 28337 and the [Content protocol control](../../packages/parity/test/content-protocol.test.ts) on 2638. Before starting Ghost, isolate the publication on an internal network without a default route. Disable container logging with the none driver and expose only the loopback forwarder. Retain the control’s local SQLite offer seed. Disable request tracing and recording throughout. Never retain keys, raw destinations, keyed requests or response content. Build with `pnpm build`, set PARITY_WORKER to 1 and repeat locally.

~~~sh
pnpm parity test/content-amp.test.ts --mode strict
pnpm parity test/content-amp.test.ts --mode changed-status
pnpm parity test/content-amp.test.ts --mode changed-destination
pnpm parity test/content-amp.test.ts
pnpm parity test/content-protocol.test.ts
~~~

Strict mode produced four Worker differences, one for each keyed AMP request. Ordinary mode checks the measured missing-page response. Changing only the copied status to 200 or flipping only the mounted destination check failed the first keyed AMP GET separately on each site. Restored diagnostics and protocol controls passed. Independent review checked ordering, exact search comparison, anonymous key exclusion and output handling.

Keep the redirect and cache decision open. Replaying the reference behavior would carry the key outside the API prefix. Article routes, other prefixes and any policy or runtime change remain separate. No redirect was followed and no exception was approved.

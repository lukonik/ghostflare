# G12f · Index access after discovery and privacy changes

30 December 2026 · [#345](https://github.com/lukonik/ghostflare/issues/345) · Requires [#332](G12f-public-index.md) and [#46](G12g.md) · [G12](../gaps.md#g12)

**Ghost redirected both disabled index paths to the site root. The Worker ignored the setting.** The private-site gate worked for the article on both publications. An absent index cannot show how a future Worker implementation will protect its contents.

## Comparison

The [Ghost service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/services/llms/service.js) considers publication privacy and the discovery flag. Its [handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/services/llms/handler.js) passes a private request to the next handler. The [discovery middleware](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/web/middleware/llms-discovery.ts) omits its headers while disabled or private. The [comparison](../../packages/parity/test/llms-index-access.test.ts) extends the [route tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-frontend/llms-routes.test.js) across four Owner edits, with a fresh settings read after each one.

One public article established the site state. Independent guests read `/llms.txt` and `/.well-known/llms.txt` without following redirects. Each restricted check ran twice per path.

| State | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Public, including both restorations | 200 plain text, public for 3,600 seconds, discovery headers and exact article entry | 404 HTML, private and no-store, no entry or discovery |
| Discovery disabled on a public site | 302 to /, plain text, no Cache-Control | Setting omitted. Same public 404 |
| Private, anonymous | 302 to the private gate with the encoded path, plain text, no Cache-Control | Same destination and status, no content type, private cache directives |
| Private, valid site grant | 404 plain text, private cache directives | 404 HTML, same private cache directives |

On Ghost the Owner saw true, false and true as discovery was disabled and restored. The [Worker settings endpoint](../../apps/worker/src/auth/settings.ts) returned 200 but omitted the setting on all nine observations. Both saved the privacy changes. A separate guest obtained a valid grant and could read the article while the anonymous guest still received a redirect. Neither private index response exposed the checked article text, title, slug, post section or grant password. Discovery headers were absent in all restricted states. Each public restoration recovered its original response body after replacing only the local origin.

Strict mode retained 33 Worker differences. Nine concern the absent setting. Twelve concern the public metadata and entry across three rounds. The other twelve cover two paths and two reads for each of the three restricted states.

## Reproduce and review

Use the [workspace](../../docs/workspace.md), [local reference](../../docs/reference.md), Chrome and [isolated transport](G04e-local-feature-metadata.md#reproduce). Use disposable publications on 28672–28673, 28632–28633 and 2600–2601. Disable container logging and verify the publication has no default route. Expose only loopback forwarders and verify teardown. Never open a discovery URL or allow external notifications. Leave PARITY_TARGET and PARITY_WORKER unset for Ghost, then build with `pnpm build` and repeat locally with PARITY_WORKER set to 1.

~~~sh
pnpm parity test/llms-index-access.test.ts --mode strict
pnpm parity test/llms-index-access.test.ts --mode changed-disabled
pnpm parity test/llms-index-access.test.ts --mode changed-private
pnpm parity test/llms-index-access.test.ts
pnpm parity test/public-llms-index.test.ts test/private-site.test.ts
~~~

Changing just the first copied disabled status to 200 failed that check on each site. Changing the first anonymous private status to 200 failed only the separate gate check. Restored diagnostics and adjacent public and private controls passed. Independent review checked network isolation, grant separation, the two paths, failure locations and restoration. Keep private routing policy, full text, Markdown, sitemap and notifications open.

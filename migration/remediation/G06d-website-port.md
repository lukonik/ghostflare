# G06d · Author websites with a numeric port

30 December 2026 · [#344](https://github.com/lukonik/ghostflare/issues/344) · Requires [#330](G06d-author-website.md) through #21, #22 and #41 · [G06](../gaps.md#g06)

**The four website differences are fixed.** The original comparison passed on Ghost 6.85.0. The unchanged Worker rejected a bare host with a port and path. The fresh Admin read and the first and warm public reads still showed the previous address.

## What changed

The [Ghost user model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/user.js#L127-L135) adds HTTP when the submitted website lacks a valid web protocol. The [schema](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/schema.ts#L302-L306) then validates the result. The [Worker](../../apps/worker/src/auth/directory.ts) previously treated a dotted hostname before a colon as a scheme. It now checks that ambiguous prefix for a valid domain followed by digits and a slash or the end of the input. The existing web protocol, credential and length checks still run after normalization.

The [paired comparison](../../packages/parity/test/author-website.test.ts) extends the [Admin user tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/users.test.js) and [author projection checks](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/content/author-fields.test.ts). An invited Author with a published byline made eight updates. Both publications returned 200 on every update.

| Input | Stored website on both sites |
| --- | --- |
| First host and path without a port | HTTP with the original path |
| First host with port 8080 and path, bare then explicit HTTP | HTTP with the same port and path |
| Second host with port 8443, bare then explicit HTTPS | HTTP then HTTPS, no path added |
| Second host and port with a path | HTTP with the path |
| Second host and port with explicit HTTP and no path | Exact input |
| First host, port and path with explicit HTTPS | Exact input |

After each write, a fresh Author read and both public reads by slug agreed. The second Worker read was a cache hit. The public projection contained exactly the requested ID, slug and website. A malformed value returned 422 and an attempted edit of the Owner returned 403. The secure address survived both refusals. The independent Owner profile never changed. No submitted address was visited.

## Reproduce and review

Use the [workspace](../../docs/workspace.md) and [local reference](../../docs/reference.md) with captured mail, Chrome and disposable publications on ports 28171–28172, 2372–2373, 2388–2389 and 2394–2395. Leave PARITY_TARGET and PARITY_WORKER unset for Ghost. Run the paired commands first on Ghost, then after `pnpm build` with PARITY_WORKER set to 1. Keep all raw output private.

~~~sh
pnpm parity test/author-website.test.ts --mode strict
pnpm parity test/author-website.test.ts --mode changed-update
pnpm parity test/author-website.test.ts --mode changed-published
pnpm parity test/author-website.test.ts
pnpm parity test/authors-api.test.ts test/authors-profile.test.ts test/authors.test.ts
~~~

Both strict runs passed. Replacing the copied bare-port update with the original profile value failed only the update check. Replacing the warm second-host path with a stale address failed only that public check. Restoration and all three adjacent comparisons passed on both sites.

Run `pnpm --filter @ghostflare/worker exec vitest run test/author-website.test.ts` for the [13 validation cases](../../apps/worker/test/author-website.test.ts). The 2,000-character boundary includes the HTTP prefix. One more character, malformed labels and ports, unsupported schemes and credential-bearing inputs failed validation. Independent review checked both domains, validation order, Owner isolation and field selection. Other URL forms, slug handling and cache policy remain separate.

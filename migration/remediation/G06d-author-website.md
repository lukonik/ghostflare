# G06d · Saving an Author website with a port

30 December 2026 · [#330](https://github.com/lukonik/ghostflare/issues/330) · Requires #21, #22 and #41 · [G06](../gaps.md#g06)

**The Worker refused a bare host with a port and retained the previous website.** The same address with an explicit HTTP scheme saved successfully.

The [website correction](G06d-website-port.md) cleared these four differences under [#344](https://github.com/lukonik/ghostflare/issues/344). The results below describe the original comparison on [371142f](https://github.com/lukonik/ghostflare/commit/371142fa8793753cce83412f379858c35287adfe).

## Comparison

The [Ghost user model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/user.js#L127-L135) supplies HTTP when protocol validation fails. The [schema](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/schema.ts#L302-L306) checks the resulting value. The [Worker profile validator](../../apps/worker/src/auth/directory.ts) treats the dotted host before the colon as a scheme and skips the prefix. The existing URL check then refuses the value.

The [paired test](../../packages/parity/test/author-website.test.ts) extends the [Admin user cases](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/users.test.js) and [Content fields](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/content/author-fields.test.ts). A separately invited Author started with a valid HTTPS profile and a published byline. The Author edited their own profile. Each step included a new Admin read, an independent Owner check and two public author reads by slug. The second Worker read was a cache hit. The public lookup requested only id, slug and website. No example URL was visited.

| Website submitted | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| `avery.example.test/about` | 200, `http://avery.example.test/about` | Same |
| `avery.example.test:8080/about` | 200, `http://avery.example.test:8080/about` | 422 ValidationError, prior portless value retained |
| `http://avery.example.test:8080/about` | 200, explicit value retained | Same |
| Invalid input, then edit of the Owner | 422 then 403, explicit value retained | Same |

The Worker returned `Validation (isEmptyOrURL) failed for website users.website`. The response status, fresh Author read and both public reads account for four differences. Identity and slug stayed stable. The Owner profile was unchanged and the public data contained no checked staff fields or addresses.

## Reproduction and review

Use the [frozen workspace](../../docs/workspace.md), [local reference](../../docs/reference.md), Chrome, captured mail and free ports 28171–28172, 2372–2373, 2388–2389 and 2394–2395. Leave PARITY_TARGET and PARITY_WORKER unset for Ghost. Run the commands below, then run `pnpm build`, set PARITY_WORKER to 1 and repeat. Use disposable publications and keep raw output private.

~~~sh
pnpm parity test/author-website.test.ts --mode strict
pnpm parity test/author-website.test.ts --mode changed-update
pnpm parity test/author-website.test.ts --mode changed-published
pnpm parity test/author-website.test.ts
pnpm parity test/authors-api.test.ts test/authors.test.ts test/authors-profile.test.ts
~~~

The ordinary and strict runs both use Ghost expectations. Both pass on Ghost and fail at those same four checks on the Worker. The copied portless update used the initial website. The copied warm read used a stale address. Each change added one specific failure per target. Restoration returned each to its original result.

Independent review checked the invitation, role boundary, public projection and copied observations. No runtime or validation policy changed. Other URL forms, tag edits, slug handling and combined filters remain open.

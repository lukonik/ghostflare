# First setup accent color

2 January 2027 · [#403](https://github.com/lukonik/ghostflare/issues/403) · [G13a](../gaps.md#g13) · Requires [#329](https://github.com/lukonik/ghostflare/issues/329), [#43](https://github.com/lukonik/ghostflare/issues/43)

**Ghost kept the chosen color across a refused second setup and restart. Without a color it kept `#FF1A75`. The Worker omitted the color from both reads in both cases.**

The [setup comparison](../../packages/parity/test/setup-accent.test.ts) follows the [pinned schema and settings write](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/auth/setup.ts), the [public site serializer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/site.ts) and the [setup tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/setup.test.ts). With a blog title present, `doSettings` appends a truthy accent. The [default settings](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/default-settings/default-settings.json) supply the fallback. The [Worker setup](../../apps/worker/src/auth/owner.ts) and [site settings](../../apps/worker/src/auth/settings.ts) omit the field.

## Two fresh sites

Each began unconfigured with an empty local inbox. Setup returned 201 and the first Owner session returned 201. The comparison checked the configured state, Owner identity, title, description, group of site settings and an independent anonymous site read. It repeated these checks after a second setup with a different title and color returned 403, and again after restarting with the first session.

| Input | Ghost settings and public site at all three reads | Worker at all three reads |
| --- | --- | --- |
| `#2376ab` | `#2376ab` | Both absent |
| Omitted | `#FF1A75` | Both absent |

Neither absent field was an explicit null. Each Ghost inbox held one matching welcome throughout the three observations. Each Worker inbox stayed empty. Strict mode reported twelve color differences and six inbox differences. The ordinary comparison checks those outcomes independently. The repeated setup changed neither identity nor the original title and description.

## Review and limits

Changing only the copied saved color after restart and only the copied refusal status each failed once on both targets. Independent review checked the original session, public read and local inbox separately. In a preliminary Ghost run a second login returned 403. The comparison keeps the first session and draws no conclusion about additional logins. No theme was installed. Invalid colors, explicit null input, onboarding and delivery outside this bounded observation remain open.

## Reproduce

Reserve 28160 and 28161 and use a loopback mailbox only. Keep the [description cases](G13a-first-description.md) separate. Use a fresh isolated Ghost 6.85.0 site per run with `PARITY_TARGET` and `PARITY_WORKER` unset. Run from the repository root. Then build with `pnpm build`, set `PARITY_WORKER=1` and repeat on disposable local Workers. Keep captures, credentials and responses private.

~~~sh
pnpm parity test/setup-accent.test.ts --mode strict
pnpm parity test/setup-accent.test.ts --mode changed-color -t "Custom setup accent"
pnpm parity test/setup-accent.test.ts --mode changed-refusal -t "Custom setup accent"
pnpm parity test/setup-accent.test.ts
pnpm parity test/setup-description.test.ts
pnpm parity test/installation.test.ts
pnpm parity test/settings.test.ts
~~~

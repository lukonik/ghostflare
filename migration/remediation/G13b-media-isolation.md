# G13b · Same filename on two publications

30 December 2026 · [#350](https://github.com/lukonik/ghostflare/issues/350) · Requires #43 · [G13](../gaps.md#g13)

**Two sites served different PNG bytes at the same path, even after both restarted.** The result held when either site uploaded first on Ghost 6.85.0 and on the local Worker.

The [image endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/images.js) saves through [LocalStorageBase.save](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/adapters/storage/LocalStorageBase.ts), which selects a unique name in its own directory. The [Worker](../../apps/worker/src/media/index.ts) reserves objects in that publication’s MEDIA binding.

The [installation test](../../packages/parity/test/installation.test.ts) uses separate origins, Owner cookie jars, titles and disposable volumes or local Wrangler directories. Each pair starts empty. Both uploads returned 201 with their own origin and the same pathname within that pair. A UTC month change during the uploads requires a fresh run. Anonymous GETs without redirect following returned 200 and PNG content, matching every byte of the local fixture and excluding the peer. Both Owners still read their own profiles and site titles after restart. The original distinct-name comparison retained peer 404s, independent settings, drafts and published reads.

## Reproduce

Follow the [workspace](../../docs/workspace.md) and [local reference](../../docs/reference.md) setup with Chrome and free ports 2590, 2591, 28300 and 28301. Unset PARITY_TARGET and PARITY_WORKER. Run on Ghost first, then run `pnpm build` and repeat with PARITY_WORKER set to 1.

~~~sh
pnpm parity test/installation.test.ts -t same-name
pnpm parity test/installation.test.ts -t "Second publication uploads first" --mode changed-media-first
pnpm parity test/installation.test.ts -t "First publication uploads first" --mode changed-media-second
pnpm parity test/installation.test.ts
~~~

Substituting the peer bytes in a copy failed the selected site’s own-byte assertion on each target. All three restored tests passed on each. Independent review checked both orders, date partition, separate sessions, exact content and post-restart checks. Themes, member data, queues, telemetry, missing bindings, older schemas and hosted isolation remain separate. No runtime change or exception.

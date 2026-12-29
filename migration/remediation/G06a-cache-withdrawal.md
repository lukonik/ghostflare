# A delayed Content list fill during withdrawal

[Phase 8.5 · #318](https://github.com/lukonik/ghostflare/issues/318) · 29 December 2026 · [G06a](../gaps.md#g06) · Stories 11, 12, 15, 22 and 26 · Requires #15, #16, #28 and #32, with #32 verified through #295 and #129.

## Expected and observed

The [comparison](../../packages/parity/test/cache-withdrawal.test.ts) checks the [posts public cache](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/posts-public/index.ts) and the [response pipeline](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/api-framework/src/pipeline.ts#L480-L506) beside the [Worker revision key](../../apps/worker/src/posts/cache.ts). The [pinned cache fixture](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-server/public-response-caches.isolated.test.ts) supplies the cold-boot configuration. Each run starts with an Owner draft, publishes it and requests a cold keyed Content posts list as an anonymous reader.

On the default Ghost boot the posts cache is disabled and the browse adapter is absent. That initial request finishes before withdrawal. A separate Ghost boot enables the posts cache and selects MemoryCache. The [container-only probe](../../packages/parity/ghost-cache.cjs) wraps the actual retained adapter. A [second Worker reader](../../packages/parity/cache-reader.mjs) wraps the real Cache API. Both probes opt in for this comparison alone. They hold the store only after the unique title appears in the serialized list.

While held, the Owner withdraws using the publication revision returned by the last write. A fresh Admin read checks draft status, identity, title and the new revision. The comparison requires the actual Ghost reset or committed D1 revision change before one release. It drains the first request and repeats the identical URL twice without clearing anything.

| Target | First list | First repeat | Second repeat |
| --- | --- | --- | --- |
| Default Ghost | 200 with marker | 200 absent | 200 absent |
| Configured Ghost | 200 with marker after release | 200 hit, still present | 200 hit, still present |
| Worker | 200 miss with marker after release | 200 miss, absent | 200 hit, absent |

Configured Ghost stored the original response after its reset. The Worker’s first store used the old revision and both later lookups used the new one. Every public slug and keyed Content slug returned 404 without the marker. The test checks the post ID as well as the title, and the complete probe sequence rejects duplicate, missed or timed-out holds. It never injects a cache hit or a site-change event. Teardown releases a pending hold, drains the read, restores wrappers and disposes the clients and publication with bounded waits.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md) and [pinned Ghost 6.85.0 reference](../../docs/reference.md) with the image already local and free loopback ports 28182. Keep all synthetic data, logs, captures and credentials private. Run the altered modes individually and check the failure labels before restoring.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
$test = 'test/cache-withdrawal.test.ts'
try {
  foreach ($site in 'ghost','worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    if ($site -eq 'worker') { pnpm build }
    pnpm parity $test
    pnpm parity $test --mode changed
    pnpm parity $test
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Review and limits

Independent review checked real adapter calls, the hold and reset order, duplicate protection and bounded cleanup. No change to cache policy. The altered run flips only the first repeat’s observed marker. It must fail once per publication. Ordinary mode distinguishes the observed cache configurations. Retain the uninstrumented `withdrawal`, `restricted` and `cache` comparisons. Keep the Worker revision guard and leave any change to withdrawal policy for review. Tier, theme and settings changes, other list shapes, real distributed caches and hosted behavior remain open.

This comparison changes no runtime behavior and approves no exception.

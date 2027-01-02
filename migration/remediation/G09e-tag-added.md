# One public tag creation

This records the original comparison. The [direct public tag implementation](G09e-public-tag-delivery.md) now requires registration and delivery on both sites. Use its commands for current checks.

2 January 2027 · [#372](https://github.com/lukonik/ghostflare/issues/372) · [G09e](../gaps.md#g09) · Requires #42, #23 and #21

**Ghost accepted `tag.added` and sent one signed callback. The Worker rejected registration with 422 ValidationError.** Tag creation and editing worked on both.

## What reached the receiver

The pinned [tag model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/tag.js) raises an added event and the [webhook listener](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/webhooks/listen.js) forwards it outside imports. The [tag webhook test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-webhooks/tags.test.js) checks the current tag. The Worker [registration schema](../../apps/worker/src/webhooks/admin.ts) accepts only the [listed post events](../../apps/worker/src/webhooks/target.ts).

The [comparison](../../packages/parity/test/tag-added-webhook.test.ts) used separate loopback paths for a supported post publication control and the new tag hook on one synthetic integration. Both sites registered the control with 201. After the second request, an independent read found both hooks on Ghost and only the control on the Worker.

| Step | Ghost | Worker |
| --- | --- | --- |
| Create and reread a public tag | One 204 delivery. Current ID, name, slug, visibility and URL matched. Previous was an empty object. | Saved tag matched. No callback. |
| Rename and reread | No further delivery in 1.1 seconds | No delivery in 1.1 seconds |
| Remove the added hook if present, then create another tag | Only the control remained. No further delivery in 1.1 seconds. | Only the control remained. No delivery in 1.1 seconds. |
| Remove the control | Empty list | Empty list |

The receiver checked content length, JSON, version, no authorization or cookie header, and the HMAC of the exact body followed by the timestamp. The timestamp was within ten seconds of receipt. A later integration read showed 204. The Worker could not reach those delivery checks or tag hook removal.

## Reproduce

Use disposable Ghost 6.85.0 on 28263 with the isolated [receiver](../../packages/parity/webhook-ghost-target.ts) on 28264. Keep `PARITY_TARGET` and `PARITY_WORKER` unset. After `pnpm build`, set `PARITY_WORKER=1` and repeat on local bindings. Do not supply an external target. Run the publication controls separately in their own disposable fixtures.

~~~
pnpm parity test/tag-added-webhook.test.ts --mode strict
pnpm parity test/tag-added-webhook.test.ts --mode changed
pnpm parity test/tag-added-webhook.test.ts --mode changed-count
pnpm parity test/tag-added-webhook.test.ts
pnpm parity test/publication-webhooks.test.ts -t "Signed webhook deliveries|Default transport"
pnpm parity test/webhook-permissions.test.ts
~~~

Strict mode passed on Ghost. Only the required 201 for tag registration failed on the Worker. On Ghost a copied slug change failed the callback comparison. On the Worker an invented tag event failed the absence check. Adding a callback to the final count separately failed on both. Each ordinary run passed after restoration.

## Review and limits

Independent review checked registration, the loopback restriction, exact signature verification, cleanup and both observation periods. The tag case published no post. Longer delays, retries, scheduling, other events, imports and external delivery remain untested.

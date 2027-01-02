# Deliver a public tag callback

2 January 2027 · [#389](https://github.com/lukonik/ghostflare/issues/389) · [G09e](../gaps.md#g09) · Requires [#372](G09e-tag-added.md) and #42

**Both sites now accept `tag.added` and send a signed callback when an authorized caller creates a public tag directly.** Before this change the Worker returned 422 at registration.

## From creation to receipt

The pinned [endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/tags.js) checks permission. The [model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/tag.js) treats names beginning with a hash as internal and emits an event on creation. The [listener](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/webhooks/listen.js) excludes imports. The [serializer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/webhooks/serialize.js) uses an Admin projection. The [trigger](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/webhooks/webhook-trigger.js) signs the body and timestamp when a secret is present.

The Worker [registers one additional event](../../apps/worker/src/webhooks/admin.ts). After the [direct insert](../../apps/worker/src/posts/tags.ts), the [Admin handler](../../apps/worker/src/posts/admin.ts) schedules delivery using the committed row. The [sender](../../apps/worker/src/webhooks/delivery.ts) requires public visibility and the configured Admin origin. It uses the same tag fields as a fresh Admin read. Each send rechecks the [allowed target](../../apps/worker/src/webhooks/target.ts) and saved hook revision. Redirects remain manual and the existing two-second deadline applies.

| [Paired scenario](../../packages/parity/test/tag-added-webhook.test.ts) | Ghost and Worker |
| --- | --- |
| Register a publication control and a signed tag hook | Two 201s. Both present with empty receipts |
| Repeat the tag registration | Typed 422 and unchanged list |
| Submit an empty tag name | Typed 422, no callback |
| Create and reread the public tag | One request, complete current tag including URL, empty previous object |
| Read the registration again | 204, timestamp present, no error |
| Rename, then remove the hook and create another tag | No further request. Removing the remaining control left an empty list |

Each quiet observation lasted 1.1 seconds. The check used the exact UTF-8 bytes, content length, v6.85 version and HMAC with a 13-digit timestamp within ten seconds of receipt. The receiver saw no authorization header, cookie, staff password or signing secret.

## Reproduce

Use [local setup](../../docs/workspace.md) with the pinned image, an isolated network and the [loopback receiver](../../packages/parity/webhook-ghost-target.ts) only. Leave PARITY_TARGET and PARITY_WORKER unset. Run the first three commands on Ghost, then build with `pnpm build`, set PARITY_WORKER=1 and repeat. Run the local unit tests separately.

~~~sh
pnpm parity test/tag-added-webhook.test.ts --mode strict
pnpm parity test/publication-webhooks.test.ts -t "Signed webhook deliveries|Default transport"
pnpm parity test/webhook-permissions.test.ts test/webhook-edit-conflict.test.ts test/tags-api.test.ts
pnpm --filter @ghostflare/worker exec vitest run test/tag-webhook.test.ts test/webhooks.test.ts
~~~

Repeat the first command with `changed`, `changed-count` and then without a mode. A wrong copied slug and a separate extra callback each failed only their own assertion. Strict and restored runs passed. The post delivery, permission, conflict and tags controls passed at their existing expectations.

## Review and limits

The [D1 checks](../../apps/worker/test/tag-webhook.test.ts) cover Contributor denial, invalid input, an aborted insert, explicit and hash-forced internal tags, a removed destination, a disabled origin, a 503 and a later successful receiver. There was no retry. Independent review verified the visibility check, target revision, signature, receipts and the separate [draft writer precondition](G02c-timed-draft-recovery.md). It also found the old refusal prediction in the parity guide, now corrected.

Preserve [the duplicate edit difference](G09d-webhook-edit-conflict.md) and the D1 uniqueness constraint. This scope does not establish parity for internal tags, imports, inline creation, other events, concurrent registration changes in flight, longer delays or live delivery.

The [manifest](../manifest.json) and [audit](../audit/remediation.mjs) trace the direct insert, hook registration, serialization and the signed comparison. The tag test remains assigned to #372.

# Signed callbacks for a public tag rename

2 January 2027 · [#401](https://github.com/lukonik/ghostflare/issues/401) · [G09e](../gaps.md#g09) · Requires [#389](G09e-public-tag-delivery.md), #21 and #42

**A direct rename of a public tag now sends one signed `tag.edited` callback.** The [comparison](../../packages/parity/test/tag-edited-webhook.test.ts) kept the slug unchanged so an integration could identify exactly which previous values belonged in the event.

## From the write to the receiver

On Ghost 6.85.0 the [tag model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/tag.js) emits an edit after the update. The [event plugin](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/base/plugins/events.js) supplies changed fields. The [listener](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/webhooks/listen.js) skips imports. The [serializer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/webhooks/serialize.js) selects changed keys from the previous Admin projection. The [upstream test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-webhooks/tags.test.js) also changes the slug.

Ghost accepted both registrations. The unchanged Worker returned 422 on the edit registration. A separate control confirmed that only the creation registration existed and that accepted edits sent no additional request.

The Worker [registration endpoint](../../apps/worker/src/webhooks/admin.ts) now accepts the edit event. The [tag handler](../../apps/worker/src/posts/tags.ts) passes the earlier row and the result of the [revision-checked update](../../packages/database/src/tags.ts) to the [Admin dispatcher](../../apps/worker/src/posts/admin.ts). With no returned row it stops at 409. The [sender](../../apps/worker/src/webhooks/delivery.ts) checks both identities and visibility, selects changed public fields and adds the old timestamp. An update that changes only the revision sends nothing.

| Action | Ghost and updated Worker |
| --- | --- |
| Register one creation and one edit destination | Two 201s with empty receipts |
| Create the public tag | 201, one creation callback with an empty previous object. The edit receipt stayed empty |
| Try an empty name | Typed 422. Fresh read, both registrations and request count unchanged |
| Rename with the same slug | 200. Same URL and ID, newer timestamp. One edit callback with the complete fresh Admin projection. Only the prior name and timestamp appeared in `previous` |
| Remove the edit registration and rename again | 204 on removal, successful edit, no additional request. Creation receipt unchanged |

Both callbacks used the exact UTF-8 byte count, JSON and v6.85. The receiver verified HMAC over the body and 13-digit timestamp within ten seconds of receipt. Neither request carried an authorization header, cookie, password or secret. Both receipts showed 204, a time and no error. Each quiet interval lasted 1.1 seconds.

## Reproduce

Use isolated publications and only the [loopback receiver](../../packages/parity/webhook-receiver.ts). Reserve 28573–28574 for this check. Leave `PARITY_TARGET` and `PARITY_WORKER` unset for sealed Ghost. Run the following, build with `pnpm build`, then repeat with `PARITY_WORKER=1`. Keep the local transport override confined to the fixture.

~~~sh
pnpm parity test/tag-edited-webhook.test.ts --mode strict
pnpm parity test/tag-edited-webhook.test.ts --mode changed
pnpm parity test/tag-edited-webhook.test.ts --mode changed-count
pnpm parity test/tag-edited-webhook.test.ts
pnpm parity test/tag-added-webhook.test.ts --mode strict
pnpm parity test/webhook-edit-conflict.test.ts
pnpm parity test/webhook-edit-conflict.test.ts --mode strict
pnpm parity test/webhook-permissions.test.ts test/tags-api.test.ts
pnpm parity test/publication-webhooks.test.ts -t "Signed webhook deliveries|Default transport"
~~~

## Review and limits

The copied prior name and an extra copied request after removal failed independently. Strict and restored rename checks passed. The [duplicate edit](G09d-webhook-edit-conflict.md) still produced a 200 and two matching registrations on Ghost. The Worker returned 422 and preserved both original registrations. The status, persisted name and event remain different in that strict comparison. D1 uniqueness remains in force.

Independent review checked delivery after a successful write, the two public versions and the existing origin, hook revision and receipt guards. Redirects remain manual with a two-second deadline. [Worker tests](../../apps/worker/test/tag-webhook.test.ts) suppressed callbacks on role refusal, validation failure, rollback, a simulated zero-row update, an unchanged edit and internal tags, including transitions in both directions. A subsequent public edit sent only the changed slug, description, metadata and prior timestamp alongside the current tag.

The additional fields and internal guards have Worker-only coverage. The comparison makes no claim about simultaneous writers, imports, tags created through posts, deletes, retries, external delivery or other event types.

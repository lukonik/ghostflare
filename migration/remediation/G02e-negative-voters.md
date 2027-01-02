# The staff list of negative voters

2 January 2027 · [#370](https://github.com/lukonik/ghostflare/issues/370) · [G02e](../gaps.md#g02) · Requires #36 and #33 through #32

**The two staff counters agree. Only Ghost served the list of readers who disliked the comment.** A signed-in member and a guest were refused on both systems.

## What the Owner could read

The [pinned endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/comment-dislikes.js) uses comment permissions. The [service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-service.js#L759) checks the comment, filters its negative scores and includes members. The [upstream test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/comments.test.js#L2756) supplies two negative scores and one positive. The [Worker route](../../apps/worker/src/comments/index.ts#L206) handles a singular dislike and plural reports but has no plural dislikes read.

The [local check](../../packages/parity/test/staff-dislike-details.test.ts) used an author and three other readers. It checked each reader’s own selection. The Owner saw two dislikes and one like before and after the list requests.

| Caller of GET comments/:id/dislikes/ | Ghost | Worker |
| --- | --- | --- |
| Owner | 200 private, no-store JSON. Both negative voters and the requested comment matched. The positive voter was absent. | 404, zero bytes, no media type or cache policy |
| Negative voter with only a member session | 403 NoPermissionError | Same |
| Guest | 403 NoPermissionError | Same |

The Ghost page had limit 15, total two, one page and no adjacent page. Both refusals used private, no-store JSON without the checked comment, voter or list details. The authenticated fallback does not establish which staff roles should have access.

## Reproduce

Use a fresh, network-isolated Ghost 6.85.0 with local mail on 28168–28169 and both `PARITY_TARGET` and `PARITY_WORKER` unset. Repeat after `pnpm build` with `PARITY_WORKER=1` on local bindings. Do not permit external location requests.

~~~
pnpm parity test/staff-dislike-details.test.ts --mode strict
pnpm parity test/staff-dislike-details.test.ts --mode changed
pnpm parity test/staff-dislike-details.test.ts --mode changed-guest
pnpm parity test/staff-dislike-details.test.ts --mode changed-list
pnpm parity test/staff-dislike-details.test.ts
pnpm parity test/deep-replies.test.ts -t "Saved votes"
pnpm parity test/report-details.test.ts
~~~

Strict mode passed on Ghost. The Worker missed the Owner status, private and no-store directives and JSON type. On both sites the first two changes misclassified a negative vote and substituted a successful guest request. The last removed a Ghost row or added a byte to the empty Worker observation. Each failed the intended checks separately. The restored comparison passed.

## Separate report control

The unchanged [reporter assertion](../../packages/parity/test/report-details.test.ts#L60) expects a serialized empty object. With location lookup refused on loopback, the existing-member sign-ins on isolated Ghost left the reporter field null. The [session exchange](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-ssr.js#L264) continues on lookup failure. The [members service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/members-api.js#L460) saves a location only on a result. The [Worker report projection](../../packages/database/src/comments.ts#L159) always supplies the serialized empty object.

A second sealed reference run supplied an empty JSON object for exactly two lookups. The same report test then passed, including its desktop and phone interactions. To reproduce that control, give only the disposable Ghost process a test trust root, map the lookup hostname to container loopback and serve the pinned GET path over local HTTPS with a 200 empty JSON object. Keep the network internal without a default route and count requests without storing addresses. Remove the fixture and its trust material with the publication. For the failure branch keep the loopback mapping and omit the listener. No external lookup or assertion change is needed. The difference after failure remains open.

Independent review distinguished the missing Owner route from authorization, checked the two voter identities and retained the unrelated report failure. Other staff roles, more pages, tied vote times, moderation, rollback and delivery remain open.

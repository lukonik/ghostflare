# Announcement audiences after revocation

2 January 2027 · [#405](https://github.com/lukonik/ghostflare/issues/405) · [G17c](../gaps.md#g17) · Requires [#391](https://github.com/lukonik/ghostflare/issues/391), [#382](https://github.com/lukonik/ghostflare/issues/382), [#31](https://github.com/lukonik/ghostflare/issues/31)

**Ghost returned a private 200 for every direct announcement request. The Worker returned an empty 404 for all 72, including requests from the intended audience.** A missing response cannot establish audience enforcement.

The [comparison](../../packages/parity/test/announcement-audiences.test.ts) follows the [members session route](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/members/app.js), [viewer selection](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/announcements.js) and [pinned member tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members/announcement.test.js). Ghost maps a visitor, a free reader and a complimentary reader to three audiences. With no content or no matching audience it returns an array containing one empty object. The [Worker settings](../../apps/worker/src/auth/settings.ts) save these options, but the [members router](../../apps/worker/src/members/index.ts) lacks the corresponding GET.

## Direct responses

Four browser contexts kept the Owner, guest and two readers separate. The Owner verified the dark background, null body and empty audience before changing anything. Each of ten updates had a separate readback. Settings returned to their defaults at the end.

Every stage used six requests in the order guest, tier recipient, free reader, guest, free reader, tier recipient. The recipient changed from complimentary to free while the other reader stayed free. The identities and grant state were checked independently.

| Stage | Visible with grant | Visible after revocation |
| --- | ---: | ---: |
| Default before updates or unchanged paid audience immediately after revocation | 0 | 0 |
| Visitors | 2 | 2 |
| Free members | 2 | 4 |
| Empty audience | 0 | 0 |
| Cleared body for visitors | 0 | 0 |
| Paid members | 2 | 0 |

Ghost returned the saved body and light background twelve times and the empty placeholder sixty times. All carried private and no-store directives without public caching. All 72 strict Worker responses differed. Ordinary mode requires the observed empty 404 and makes no claim about shared caches.

## Review and limits

Changing a copied saved audience and a separate guest response each failed exactly once per site. Independent review checked the readbacks, repeated caller order and unchanged paid setting immediately after revocation. The [settings checks](G17c-announcement-settings.md) passed separately. The [dismissal control](G17c-announcement-dismissal.md) retained its two initial response differences and missing guest bootstrap on the Worker. The altered dismissal and guest observations failed independently. Preview, combined audiences, paid subscriptions and a live client remain separate.

Independent visual review covered four pairs from the separate dismissal control. Both free-reader notices appeared on Ghost and neither appeared on the Worker. The guest saw no bar on either site. Only Ghost had closed and reloaded views. The images cannot establish dismissal persistence on the Worker or the status of a direct GET. The direct results above come from HTTP assertions.

## Reproduce

Reserve 28590–28591 for the direct comparison. Use only a local inbox and the [pinned local client build](G17c-announcement-dismissal.md#build-the-reference-client) for the separate viewer control. Use a fresh isolated Ghost 6.85.0 site per run with `PARITY_TARGET` and `PARITY_WORKER` unset. Run from the repository root. Then build with `pnpm build`, set `PARITY_WORKER=1` and repeat on disposable local Workers. Keep captures, credentials and responses private.

~~~sh
pnpm parity test/announcement-audiences.test.ts --mode strict
pnpm parity test/announcement-audiences.test.ts --mode changed-audience
pnpm parity test/announcement-audiences.test.ts --mode changed-response
pnpm parity test/announcement-audiences.test.ts
pnpm parity test/announcement-settings.test.ts
pnpm parity test/free-announcement-dismissal.test.ts --mode strict
pnpm parity test/free-announcement-dismissal.test.ts --mode changed-dismissal
pnpm parity test/free-announcement-dismissal.test.ts --mode changed-guest
pnpm parity test/free-announcement-dismissal.test.ts
~~~

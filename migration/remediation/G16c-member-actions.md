# Confirm or cancel member sign-out

2 January 2027 · [#396](https://github.com/lukonik/ghostflare/issues/396) · [G16c](../gaps.md#g16) · Requires [#378](G16c-session-revocation.md) through #364 and #40

**Cancel leaves both devices signed in. Confirming signs out the selected member from both devices.** Before the change the Worker had the authorized DELETE but lacked the [Member actions entry](G16c-admin-session-removal.md).

The pinned [menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/members/detail/member-actions-menu.tsx) and [dialog](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/members/detail/member-logout-modal.tsx) define the flow. The [Worker action](../../apps/worker/src/admin/member-actions.tsx) checks the connected detail route and rereads the member ID, UUID, name and address before sending one bodyless DELETE. While pending it prevents dismissal and duplicate submissions. It does not retry automatically.

## Browser and API checks

The [paired browser test](../../packages/parity/test/admin-member-session-removal.test.ts) separated the following cases.

| Action | Observed on both sites |
| --- | --- |
| Guest, reader and Editor tried the endpoint | 403 NoPermissionError. The Editor had no member action. |
| The same staff user became Administrator | The action opened. A held test refusal disabled both buttons, blocked Escape and showed an error after one attempt. Both sessions remained active. |
| Owner chose Cancel | Cancel had initial focus. No DELETE occurred. The member detail and both sessions remained available. |
| Owner confirmed | One DELETE for the selected member returned 204. The dialog closed and success appeared on the same detail. |
| Fresh reader checks | Both target browsers lost protected access. The other member and Owner stayed signed in. The saved account and newsletter choices survived. |
| Pending link and new sign-in | The earlier link still worked. A fresh sign-in in one target browser left the second signed out. |

The held Administrator response came from the test. The [direct API control](../../packages/parity/test/admin-member-session-api.test.ts) covers actual authorization, including role changes and same-address staff. A separate Worker test substituted a stale address in the detail read and confirmed no DELETE.

## Reproduce

Use the [local workspace](../../docs/workspace.md) and [pinned reference](../../reference/compose.yaml). Start fresh for each case. Use Chrome, synthetic data and loopback only. Run Ghost 6.85.0 on an internal network without a default route, using the local image and loopback forwarder. Keep mail local and all observations private. Leave `PARITY_TARGET` and `PARITY_WORKER` unset. Then run `pnpm build`, set `PARITY_WORKER=1` and repeat.

~~~sh
pnpm parity test/admin-member-session-removal.test.ts --mode strict
pnpm parity test/admin-member-session-removal.test.ts --mode changed-target
pnpm parity test/admin-member-session-removal.test.ts --mode changed-other
pnpm parity test/admin-member-session-removal.test.ts
pnpm parity test/admin-member-session-api.test.ts --mode strict
~~~

## Review and limits

In the first integrated Ghost run with a changed target, interception started before the pending state appeared. The check stopped at the enabled confirmation button and never reached the changed result. The test now holds the response and waits for both disabled buttons together. It still exercises a second click and Escape and requires one request.

On the corrected test, strict and restored visits passed. Replacing one copied target status and dropping the peer identity each failed only its intended assertion. Independent review checked the timing correction, current member guard, cancellation and isolation.

Independent visual review at 1280 × 720 found the same confirmation wording and controls. The Worker showed a simpler detail form and only the sign-out action. Ghost showed the refusal at lower left and the Worker showed it inside the dialog. Both kept the dialog open and showed a lower-left notice after success. The restricted Editor saw a blank panel in the Ghost capture and Access denied on the Worker. Neither showed the action. The authenticated Worker article had a discussion composer absent from the Ghost view. Both showed the subscriber gate after sign-out. API checks established roles and sessions independently of the images.

Changes after the last identity read, final focus after closing, other menu actions and wider navigation remain separate. No account, subscription, link policy or authority changed.

# Recover an interrupted draft save

2 January 2027 · [#380](https://github.com/lukonik/ghostflare/issues/380) · [G02c](../gaps.md#g02) · Requires [#369](G02c-draft-cancel.md) and [#373](G02d-verified-browser-return.md)

**The editor now keeps the draft open and asks the original writer to sign back in after a timed save loses its session.** Cancel keeps the work in the tab. A role refusal stops saving without asking for a password.

## What changed

Ghost separates a lost session from permission loss in [error mapping](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/session/error-mapping.ts). Its [save engine](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/engine/save-engine.ts), [dialog](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/session/reauth-dialog.tsx) and [acceptance test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-session-expiry.acceptance.test.tsx) cover resuming a pending save. The earlier Worker showed an authorization error on both the timer and Retry.

The [draft hook](../../apps/worker/src/admin/editor/use-draft.ts) pauses automatic saves after refusal. The [dialog](../../apps/worker/src/admin/editor/reauth-dialog.tsx) keeps the original email read-only and uses the existing session and verification routes. Before resuming, the editor checks the active writer, role, latest post, authorship, draft status and revision. It keeps the original revision guard, validation and upload checks. No publication is confirmed.

Another tab can change the session between those reads and the PUT. For existing post drafts the [editor request](../../apps/worker/src/admin/editor/content.ts) carries the original writer in `X-Ghostflare-Draft-Writer`. The [post handler](../../apps/worker/src/posts/admin.ts) refuses a mismatch with 403 before looking up the post. This optional precondition can only refuse a request. Existing authentication and permissions still govern access. This is a Worker safeguard, with no claim of an equivalent Ghost header.

## Browser results

The [comparison](../../packages/parity/test/draft-session-cancel.test.ts) used separate drafts for role loss and session expiry. Sharing one draft between two active editors had triggered Ghost’s presence controls during setup. A separate Owner observer checked the original revision and reopened the saved edit. Guests received 403 without the title, body, edit or private identifier.

| Step | Ghost 6.85.0 and updated Worker |
| --- | --- |
| Demote the active Editor to Author on an Owner draft | Same staff ID, one 403 for edit permission. Local text retained, no dialog or Retry, saved revision unchanged |
| Sign out before the timed save | One 403 Authorization failed and an in-place password dialog |
| Cancel, disconnect and reconnect | No sign-in or retry through 3.5 seconds. Same route, local sentence and stored revision |
| Explicit Retry while signed out | Second 403 and the dialog reopened |
| Incorrect password | 422, still signed out, no successful write |
| Return with the verified browser | 201 and exactly one successful save |
| Repeat without device trust | 403 new-device challenge. No pending access. A fresh local code verified with 200, then one successful save |

On both successful paths the independent read showed a new revision containing the edit. Another 3.5 seconds passed without a second successful write.

## Reproduce

Use [local fixtures](../../packages/parity/README.md), sealed Ghost without outbound routing, Chrome, synthetic local mail and private `PARITY_CAPTURE` storage. Reserve 28280–28281, 2372–2373 and 2375. Unset `PARITY_TARGET` and `PARITY_WORKER`, run each command separately, then build with `pnpm build`, set `PARITY_WORKER=1` and repeat.

~~~sh
pnpm parity test/draft-session-cancel.test.ts --mode strict
pnpm parity test/draft-session-cancel.test.ts --mode fresh-device
pnpm parity test/draft-session-cancel.test.ts --mode changed-edit
pnpm parity test/draft-session-cancel.test.ts --mode changed-count
pnpm parity test/draft-session-cancel.test.ts
pnpm parity test/staff-session.test.ts
pnpm parity test/staff-guards.test.ts
pnpm parity test/draft.test.ts
~~~

With the local Worker selected, run the additional controls.

~~~sh
pnpm parity test/draft-session-cancel.test.ts --mode switch-writer -t "Changing staff after"
pnpm parity test/draft-session-cancel.test.ts --mode switch-at-write -t "Switching staff during recovery"
pnpm --filter @ghostflare/worker exec vitest run test/draft-reauth.test.ts
~~~

The copied text and successful write count failed independently at reconnect. Strict, fresh-device and restored runs passed. Switching to an Editor after Cancel stopped Retry before a second PUT. Switching while the final draft read was held produced a refused PUT and left the revision intact.

## Independent review

Review identified another path through Retry after a transient save failure. Binding the original writer on every existing draft save through this mutation also covers that path. The separate simulated 500 followed by an actual account switch returned 403 on Retry. The observer saw no change. The reviewer rechecked the correction and both new account-switch controls.

Independent review compared nine pairs of editor views. After a style correction, the rejected password had a red border, the refusal dialog showed keyboard focus and the code field was clear of Resend. Ghost shows a dotted placeholder while the Worker leaves the field blank. Resend color, line breaks, shadows, type and adjacent toolbar details still differ. Ghost offers Copy content in a full-width warning after a role change. The Worker shows an inline error.

The first two-tab control stopped during setup because Playwright owned the single-page context. Opening the second tab from the first shared the actual session. The restored control reached the account switch and observed the refusal from the second writer’s session.

Keep the missing Copy content action, other save triggers, mandatory verification, resend timing, concurrent edits and published posts separate. No trust, role, authentication policy or delivery change.

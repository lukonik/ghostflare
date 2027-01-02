# A verified browser after sign-out

2 January 2027 · [#373](https://github.com/lukonik/ghostflare/issues/373) · [G02d](../gaps.md#g02) · Requires #9, #10 and #40

**After signing out, the verified browser could sign in again with the same Owner password. A fresh browser still needed a code.** The signed-out and pending sessions could neither read the Owner nor create a draft.

## What the browser retained

With mandatory verification off, Ghost’s [session service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/auth/session/session-service.ts#L231-L265) carries device verification only for the same user. [Verification and logout](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/auth/session/session-service.ts#L407-L444) separate a verified device from an active session. The [upstream session tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/session.test.js) include the different-user boundary. The [Worker](../../apps/worker/src/auth/index.ts) also checks the credentials and verification state on return.

The [staff comparison](../../packages/parity/test/staff-session.test.ts) retained setup, the first new-device challenge, invalid code, successful verification, rotation and sign-out. It reused the untouched browser context and separately opened a clean one, without copying cookies or setting trust.

| Step | Observed on both publications |
| --- | --- |
| Enter the Owner password in the verified browser after logout | 201 text/plain Created, draft Posts and matching Owner ID, name and email |
| Check the loopback mailbox | One verification message in total so far |
| Check the original and fresh browsers | Both denied identity reads and draft creation |
| Sign out again | 204 followed by both denials |
| Enter the same credentials in the fresh browser | 403 Needs2FAError with code 2FA_NEW_DEVICE_DETECTED, visible code prompt and second local verification message |
| Check the pending and previously verified contexts | Each still denied both requests |

## Reproduce

Use the ordinary legacy reference with device verification enabled, mandatory verification off and a private local mailbox. Leave 2372–2373 free. Run the staff checks sequentially.

Use the [workspace](../../docs/workspace.md) and [pinned reference](../../docs/reference.md). Leave PARITY_TARGET unset. Run the following commands separately on Ghost with PARITY_WORKER unset, then run `pnpm build` and repeat with PARITY_WORKER set to 1. Keep mail, identifiers, credentials, logs and captures private.

~~~sh
pnpm parity test/staff-session.test.ts --mode strict
pnpm parity test/staff-session.test.ts --mode changed-return
pnpm parity test/staff-session.test.ts --mode changed-fresh
pnpm parity test/staff-session.test.ts --mode changed
pnpm parity test/staff-session.test.ts
pnpm parity test/staff-guards.test.ts
~~~

In the first integrated Ghost run of `changed-fresh`, Chrome discarded the returning sign-in body on reload before the test could change the fresh result. The observer now reads the original session response at the Chrome response stage and continues it unchanged. It issues no extra sign-in and still checks the status, content type and body.

Changing the copied returning status to 403 and the fresh status to 201 failed only their respective assertions. The original challenge code mutation also failed at its intended assertion. Strict, restored and adjacent staff guards passed.

## Review and limits

Independent code review checked identity, session rotation, message counts and isolation. Matched 1280 × 800 draft Posts views showed more navigation, search and sorting controls on Ghost. The Worker placed the empty state higher and exposed Staff, Change theme and Sign out. Both challenge views offered code entry and resend. Ghost used smaller copy and a pink rounded Verify button, while the Worker used larger text and a dark rectangular button. The Ghost logo did not render reliably under isolation.

These images do not establish focus behavior. Mandatory verification, other accounts, resets, identity providers, browser restarts and mail arriving after the observed checkpoints remain separate.

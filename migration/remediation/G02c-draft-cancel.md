# Timed draft saves after sign-out

2 January 2027 · [#369](https://github.com/lukonik/ghostflare/issues/369) · [G02c](../gaps.md#g02) · Requires #9, #11 and #17

The [later recovery check](G02c-timed-draft-recovery.md) supersedes the Worker sign-in result below. The expanded comparison uses ports 28280–28281 and now exercises both sites through the saved revision.

**Both editors preserved the unsaved sentence. Only Ghost offered sign-in without leaving the editor.** A Retry on the Worker led to the same authorization error, with the saved draft still unchanged.

## Session and storage checks

The [acceptance test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-session-expiry.acceptance.test.tsx) and [save engine](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/engine/save-engine.ts) distinguish abandonment from successful reauthentication. The [dialog](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/session/reauth-dialog.tsx) offers cancellation and handles a verification code when required. The Worker [draft hook](../../apps/worker/src/admin/editor/use-draft.ts) and [editor](../../apps/worker/src/admin/editor/index.tsx) expose a save error and Retry.

The [timed comparison](../../packages/parity/test/draft-session-cancel.test.ts) used two independent Owner sessions. An observer read the saved private draft. The editor signed out through the session API, confirmed denial and inserted one sentence. No keyboard shortcut initiated the save.

| Stage | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| First timed PUT | 403 NoPermissionError, edited text in the request, sign-in dialog | Same refusal and text, inline error with Retry |
| Cancel | Text and URL retained, zero successful writes | No dialog to cancel |
| Disconnect and reconnect, then wait 3.5 seconds | Original revision and one refused PUT so far | Same |
| Retry once | Second 403 and sign-in dialog | Second 403, retained edit and unchanged revision |
| Complete in-place sign-in | One 200, no further PUT in 3.5 seconds, new revision and edited body on independent reopen | Sign-in, successful retry and reopen after recovery unavailable |

At each retention check, the observer still saw the original timestamp and Lexical document. Anonymous reads returned 403 without the private title, content, edit or UUID. Recovery on Ghost used the actual sign-in response and only the next local code if challenged. This comparison does not establish when a code must be requested.

## Reproduce

Use sealed local mail, separate browser contexts and free ports 28569–28570 and 2375. To collect private editor views, set PARITY_CAPTURE to an isolated output directory.

Use the [workspace](../../docs/workspace.md) and [pinned reference](../../docs/reference.md). Leave PARITY_TARGET unset. Run the following commands separately on Ghost with PARITY_WORKER unset, then run `pnpm build` and repeat with PARITY_WORKER set to 1. Keep mail, identifiers, credentials, logs and captures private.

~~~sh
pnpm parity test/draft-session-cancel.test.ts --mode strict
pnpm parity test/draft-session-cancel.test.ts --mode changed-edit
pnpm parity test/draft-session-cancel.test.ts --mode changed-count
pnpm parity test/draft-session-cancel.test.ts
pnpm parity test/draft.test.ts
~~~

The copied edit and successful write count each failed separately at reconnect. The restored comparison passed alongside the existing [shortcut scenario](../../packages/parity/test/draft.test.ts). Strict Worker mode still fails only on **In-place sign-in**.

## Review and limits

Independent code review checked the observer, refusal, guest exclusions, write count and conditional recovery. At 1280 × 800 the initial editors were similar, with a wider Worker title and no adjacent feature image icon. At refusal and Retry, Ghost dimmed the editor behind the password dialog. The Worker showed the authorization error in red. Both reconnect views retained the text with different error wording.

Cancel and successful save views existed only on Ghost. The separate Ghost observer reopened at 1280 × 720 and confirmed the sentence. It has no matching Worker view. Screenshots cannot establish focus order. Challenge policy, longer replay sequences and recovery after concurrent edits remain open.

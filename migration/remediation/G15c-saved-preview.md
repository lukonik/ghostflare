# Preview an earlier saved draft

2 January 2027 · [#395](https://github.com/lukonik/ghostflare/issues/395) · [G15c](../gaps.md#g15) · Requires [#379](G15c-draft-revision-read.md), [#380](G02c-timed-draft-recovery.md) and [#376](G15g-post-shortcuts.md)

**Post settings now lets the original writer read an earlier text draft without changing the current save.** The [earlier comparison](G15c-draft-history.md) found both saves in storage. After the relation became available, the Worker still lacked the settings row.

## What happens in the editor

The pinned [entry point](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/settings/post-history-section.tsx), [revision list](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/settings/post-history.ts) and [modal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/settings/post-history-modal.tsx) separate display order from save order. The [Worker dialog](../../apps/worker/src/admin/editor/post-history.tsx) checks the active writer, edit permission, draft ID and revision around the private read and before changing selection. The editor stays mounted. Only text, paragraph breaks and line breaks reach the preview. Unsupported blocks get an unavailable message.

The [paired scenario](../../packages/parity/test/draft-history-preview.test.ts) verified these outcomes on both sites.

| Check | Result |
| --- | --- |
| Independent storage and private Admin reads | Two drafts in save order, identical before and after the visit |
| Enter on Post history | Newest version first, marked Latest and selected |
| Enter on the earlier row | Original title and body, only the older row selected |
| Escape and reload | Focus returned to Post history. The editor still held the newer title, body and revision. No post write occurred. |
| Guest requests | Admin refused with 403. The public article returned 404. Neither exposed either draft. |

The fixture ages only the first stored revision by eleven minutes to force a separate save. Ghost ages the millisecond ordering field. D1 ages the creation time itself. Compare order and content independently of the displayed clock.

## Reproduce

Use the [local workspace](../../docs/workspace.md) and [pinned reference](../../reference/compose.yaml). Start fresh for each case. Use Chrome, synthetic data and loopback only. Run Ghost 6.85.0 on an internal network without a default route, using the local image and loopback forwarder. Keep mail local and all observations private. Leave `PARITY_TARGET` and `PARITY_WORKER` unset. Then run `pnpm build`, set `PARITY_WORKER=1` and repeat.

~~~sh
pnpm parity test/draft-history-preview.test.ts --mode strict
pnpm parity test/draft-history-preview.test.ts --mode changed-order
pnpm parity test/draft-history-preview.test.ts --mode changed-preview
pnpm parity test/draft-history-preview.test.ts --mode changed-revision
pnpm parity test/draft-history-preview.test.ts
pnpm parity test/draft-revision-read.test.ts --mode strict
pnpm parity test/editor-shortcuts-escape.test.ts --mode strict
pnpm parity test/draft-session-cancel.test.ts --mode strict
~~~

## Review and limits

The copied order, preview body and current revision each failed only their named check. Strict and restored visits passed. On the Worker also run `pnpm parity test/draft-history-preview.test.ts --mode guards`. A refusal, interrupted request and changed writer at entry or selection removed the private view. A dirty title disabled history. Save and Preview shortcuts inside the dialog caused no post writes.

Repeat `draft-session-cancel.test.ts` on the Worker with `--mode switch-writer -t "Changing staff after"` and `--mode switch-at-write -t "Switching staff during recovery"`. The [unit checks](../../apps/worker/test/post-history.test.ts) cover malformed data, rejected cards and escaped text.

Independent review checked writer identity, revision binding, cancellation, focus and rendering against the [pinned acceptance cases](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-settings-post-history.acceptance.test.tsx). Independent visual review compared five pairs at 1280 × 720. Both previews showed the same older text and two versions. Ghost showed Restore. The Worker omitted it and outlined the selected row. Its shorter panel exposed history immediately. Ghost required scrolling past URL, date, excerpt and feature controls. The current and reloaded editors showed the newer text. The browser assertions establish focus and write counts.

This covers saved text drafts. Rich documents, mixed histories, continuous session monitoring, retention, restoration, purge and deletion remain open.

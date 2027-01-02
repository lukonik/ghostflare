# G15g · Return from Keyboard shortcuts

2 January 2027 · [#362](https://github.com/lukonik/ghostflare/issues/362) · Phase 8.5 · Requires #20, #21, #29 and #30 · [Open scope](../gaps.md#g15)

## What the comparison showed

An Owner opened a saved private post with no pending edit in desktop Chrome. Both Post settings panels appeared. Ghost exposed a Keyboard shortcuts button. The [Worker list](../../apps/worker/src/admin/editor/post-settings.tsx) lacked that row and had no pane. The strict comparison therefore reports a missing row and an unavailable focus result. It did not observe an Escape failure on the Worker.

On Ghost the focused row opened with Enter. Close received focus. The pane displayed Formatting, Editing, Application and Inserting with 51 rows in total. One Escape dismissed the pane, left Post settings visible and returned focus to the same row. Enter reopened it and clicking Close returned focus again. The Worker could exercise none of these steps after opening settings.

On both sites the editor issued no post write. Independent Admin reads retained the same revision, title and parsed Lexical body. A guest received 404 from both the permalink and keyed Content read without the title or text. No help link was followed.

The matched Owner views show a shorter Worker list. Ghost’s pane and both return outlines were visible only in its captures. The test checked the active element separately. Shortcut execution, other roles, pending edits, mobile and other platforms remain open.

## Reproduce the earlier result

These commands describe [the baseline before the port](https://github.com/lukonik/ghostflare/commit/82f0677069fbd7390f71cf787b037c6016410366). For current behavior and ports, see [the shortcut reference](G15g-post-shortcuts.md#reproduce).

The [comparison](../../packages/parity/test/editor-shortcuts-escape.test.ts) follows [editor-settings-keyboard-shortcuts.acceptance.test.tsx](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-settings-keyboard-shortcuts.acceptance.test.tsx), [settings-subview.tsx](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/settings/settings-subview.tsx). Use the [workspace prerequisites](../../docs/workspace.md) with Chrome, disposable Ghost 6.85.0 and local D1. Leave ports 28562–28563 free for the scenario. Keep mail, provider traffic and browser access local. Use a sealed reference network, synthetic accounts and a private directory for results. Never publish raw output, captures or credentials.

Run from the repository root with `PARITY_TARGET` and `PARITY_WORKER` unset. After the reference sequence, run `pnpm build`, set `PARITY_WORKER=1` and repeat the sequence. Each command starts a fresh fixture. Inspect the expected failures individually.

```sh
pnpm parity test/editor-shortcuts-escape.test.ts --mode strict
pnpm parity test/editor-shortcuts-escape.test.ts --mode changed-availability
pnpm parity test/editor-shortcuts-escape.test.ts --mode changed-focus
pnpm parity test/editor-shortcuts-escape.test.ts
pnpm parity test/title-only-drafts.test.ts test/editorial-permissions.test.ts
```

Inverting row availability and separately substituting false for the focus result failed the named checks on both sites. Ghost expects true focus return. The normal Worker check requires an unavailable result, represented by null. Strict mode requires the Ghost observations. The restored run separately checks the measured behavior of each site.

## Independent review

Independent code and visual review distinguished the missing entry from unreachable Escape behavior at 1280 × 844. Only Ghost exposed the pane and both return states. This comparison changes no production behavior and approves no exception.

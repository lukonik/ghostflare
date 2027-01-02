# Preview with an invalid author behind Keyboard shortcuts

2 January 2027 · [#400](https://github.com/lukonik/ghostflare/issues/400) · [G15g](../gaps.md#g15) · Requires [#376](G15g-post-shortcuts.md)

**Both sites stopped Preview without writing the invalid draft. Only Ghost closed Keyboard shortcuts and returned focus to the author field.** The later recovery produced a separate write difference.

## Reachability and validation

The [upstream author test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-settings-authors.acceptance.test.tsx) removes the only author. The [settings sidebar](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/settings/post-settings-sidebar.tsx) reveals the section before the [focus helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/settings/focus-settings-field.ts) selects its control. The [Worker editor](../../apps/worker/src/admin/editor/index.tsx) opens settings and requests focus on the next frame. The [shortcuts pane](../../apps/worker/src/admin/editor/post-settings.tsx) still hides those controls.

The [browser comparison](../../packages/parity/test/shortcut-validation-focus.test.ts) opened a saved, private Owner draft at 1280 × 844. It used ordinary clicks and the enabled Preview button throughout.

| Step | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Remove the only author and click Preview | Empty, focused input. “At least one author is required.” | Same |
| Open Keyboard shortcuts | Close button focused. Author field hidden | Same |
| Click Preview again | Pane closed. Empty author input visible and focused with the error | Pane and heading still visible. Preview focused, field and error hidden |
| Close the pane if necessary and select the original Owner | Selection restored, error cleared, one PUT | Selection restored, error cleared, no PUT |

Neither invalid attempt showed a preview frame or left the editor. The writer kept the title and paragraph. A fresh Admin read confirmed the same ID, draft status, original author, title, Lexical content and revision until recovery. After recovery those content and ownership checks still passed. Guest requests for the permalink and Content API detail returned 404 without the private text throughout.

## Reproduce

Reserve 28290–28291 for the case, 28662–28663 for shortcuts and 2372–2373 and 2388–2389 for author controls. Use isolated local sessions and captured mail. Run on sealed Ghost with both `PARITY_TARGET` and `PARITY_WORKER` unset. Run `pnpm build` and repeat with `PARITY_WORKER=1`.

~~~sh
pnpm parity test/shortcut-validation-focus.test.ts --mode strict
pnpm parity test/shortcut-validation-focus.test.ts --mode changed-focus
pnpm parity test/shortcut-validation-focus.test.ts --mode changed-writes
pnpm parity test/shortcut-validation-focus.test.ts
pnpm parity test/editor-shortcuts-escape.test.ts --mode strict
pnpm parity test/authors.test.ts test/authors-api.test.ts
~~~

## Review and limits

Changing the copied focus flag and adding one to the copied validation write count failed separately. The restored runs passed. Worker strict mode retained the pending validation and recovery write differences.

Independent review separated the zero writes during validation from the later recovery. The observer counted editor post mutations by method. It did not compare recovery payloads or precise timing.

Independent visual review covered all four pairs. Both visible inputs showed the required-author error, and both pane views showed shortcuts. After Preview, the Ghost capture showed the error again while the Worker still showed shortcuts. Both recovery captures showed the selected author. Ghost showed “Saving…” at capture time and the Worker showed “Draft · Saved”. The request observer and fresh reads establish the write and stored values independently. Ghost also exposed more settings controls.

This comparison leaves the editor unchanged. It covers neither history restoration nor publication, tier errors, other roles or shortcut command execution.

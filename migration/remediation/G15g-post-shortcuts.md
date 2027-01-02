# The Post settings shortcut reference

2 January 2027 · [#376](https://github.com/lukonik/ghostflare/issues/376) · [G15g](../gaps.md#g15) · Requires #362 through #20, #21, #29 and #30

**A writer can now open Keyboard shortcuts in Post settings, scroll the list and return to the same row.** On the [earlier Worker](G15g-editor-shortcuts.md) the row was absent. The pane is read-only.

## Behavior

The [pinned list](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/settings/keyboard-shortcuts.ts) supplies the label, display style and keys. The [section](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/settings/keyboard-shortcuts-section.tsx) and [subview](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/settings/settings-subview.tsx) establish the heading, back control and focus behavior. The [Worker settings](../../apps/worker/src/admin/editor/post-settings.tsx) keep the list mounted behind the [shortcut pane](../../apps/worker/src/admin/editor/keyboard-shortcuts.tsx). The first Escape closes that pane. The [local groups](../../apps/worker/src/admin/editor/shortcut-groups.ts) use the same platform choice as [Ghost](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/utils/is-mac-platform.ts).

The [browser comparison](../../packages/parity/test/editor-shortcuts-escape.test.ts) extends the [pinned keyboard case](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-settings-keyboard-shortcuts.acceptance.test.tsx). At 1280 × 844 the Owner opened an existing private draft and entered from the focused row with Enter. On both publications the panel and heading read Keyboard shortcuts, and focus moved to Close keyboard shortcuts panel. The test compared the individual key caps and every label in order.

| Section | Rows |
| --- | ---: |
| Formatting | 12 |
| Editing | 7 |
| Application | 4 |
| Inserting | 28 |

The pane started at the top. Scrolling brought the last row into view. Escape restored the settings list and row focus. Enter reopened the pane and clicking Close returned focus again. Both parent panels closed from the editor toggle. An additional Escape at the parent list closes the Worker panel and focuses its toggle. The separate Ghost probe left its list open. That existing difference remains.

The editor issued no post write. A fresh Admin read preserved the revision, title and parsed Lexical body. Before and after the interaction a guest received 404 without draft text from the permalink and keyed Content API read.

## Reproduce

Use isolated Ghost 6.85.0 with a local mailbox on 28662–28663 and a desktop Chromium browser. Unset `PARITY_TARGET` and `PARITY_WORKER`. Repeat after `pnpm build` with `PARITY_WORKER=1` and fresh local bindings. Run the adjacent scenarios separately.

~~~
pnpm parity test/editor-shortcuts-escape.test.ts --mode strict
pnpm parity test/editor-shortcuts-escape.test.ts --mode changed-availability
pnpm parity test/editor-shortcuts-escape.test.ts --mode changed-focus
pnpm parity test/editor-shortcuts-escape.test.ts
pnpm parity test/title-only-drafts.test.ts
pnpm parity test/editorial-permissions.test.ts
pnpm parity test/admin-editor.test.ts
~~~

Both sites passed strict and restored runs. Flipping the copied row visibility and the copied Escape focus result separately failed only the corresponding assertions.

## Review and limits

Independent review checked the row, focus return and the updated platform expectations. With invalid pending author or tier edits, [Preview validation](../../apps/worker/src/admin/editor/index.tsx#L280) can try to focus a field hidden behind the pane. Saving stays blocked. Revealing the field in this state needs a separate check.

Independent visual review compared four pairs at 1280 × 844. The pane showed matching visible labels and key caps through the start of Application. Worker rows spaced the later headings slightly lower. After Escape and Close the Worker outlined the row with rounded corners, while Ghost showed thin horizontal edges. The initial row views showed no comparable outline. The Worker settings list is shorter and differs in the header and close control. The browser assertions establish active focus, all rows and scrolling beyond the visible area.

A separate source check compared all 51 labels, styles and key tokens from each platform branch to the pin. The observed browser used Ctrl labels. Mac display has no native browser evidence here. The comparison did not execute a shortcut, follow a help link or establish behavior for pending edits, pages, other roles or mobile.

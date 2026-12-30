# G05h · Choose a published page in primary navigation

30 December 2026 · [#347](https://github.com/lukonik/ghostflare/issues/347) · Requires [#339](G05h-page-suggestion.md) and [#57](G12c.md) · [G05](../gaps.md#g05)

**An Owner can now find a published page by title or path and save it with the keyboard.** On a fresh visit, the guest can follow the resulting menu link. The manual path still works independently.

## From search to the saved menu

The [Ghost hook](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/hooks/site/use-navigation-link-suggestions.ts) waits for both content indexes and displays up to five matches per group. The [Worker](../../apps/worker/src/admin/navigation-settings.tsx) uses the existing authenticated, published-only listings of up to 100 entries each. It searches the title or path case-insensitively. The [unit test](../../apps/worker/test/navigation-suggestions.test.ts) rejects draft and scheduled records, empty and placeholder URLs, network paths, other hosts, schemes and ports, and embedded credentials.

The [original comparison](G05h-page-suggestion.md) found no page option on the Worker. The [expanded comparison](../../packages/parity/test/navigation-page-suggestion.test.ts) adapts the [pinned acceptance tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/site/navigation.acceptance.test.tsx) and requires all of the following on both sites.

| Check | Result |
| --- | --- |
| Guest before selection | Published page and post returned 200, draft returned 404, no draft body |
| Empty input | Links, Pages and Posts in that order |
| Uppercase part of the slug and shared title stem | Only Lantern Quay Guide and `/pier-guide/`. The draft with a matching title stayed out. |
| ArrowDown and Enter | The input identified the active option and displayed the absolute local destination after selection. |
| Save and repeat by hand after resetting the menu | Each fresh settings read kept Home and the intended relative URL. Each guest visit reached the published heading. |
| Pages or Posts returns 500 | The other group and Homepage remained available. Neither failure changed the saved menu. |

Independent code review found a possible selection change if the Pages group arrived above a highlighted post. The editor now waits for both listings to settle, drops only a failed source and discards query data on close. The delayed test holds Pages until Posts returns and presses ArrowDown on a search matching both titles. The post stays unavailable until release, then both results appear without a selection. The test waits for previous results to clear before checking a new search. Review confirmed the correction. A close, unpublish and reopen sequence still needs a separate check.

## Reproduce

Use the [workspace](../../docs/workspace.md), [pinned reference](../../docs/reference.md), Chrome and free ports 28439, 2379 and 2682. Leave PARITY_TARGET and PARITY_WORKER unset. Run first on Ghost, then build with `pnpm build` and repeat with PARITY_WORKER set to 1.

~~~sh
pnpm parity test/navigation-page-suggestion.test.ts --mode strict
pnpm parity test/navigation-page-suggestion.test.ts --mode changed-availability
pnpm parity test/navigation-page-suggestion.test.ts --mode changed-destination
pnpm parity test/navigation-page-suggestion.test.ts
pnpm parity test/settings.test.ts test/page-uuid.test.ts
~~~

The two changed runs independently flipped availability and replaced the manually saved destination with the draft path in a copy. Each failed only its intended assertion. Restored runs, settings and page controls passed. Use `pnpm --filter @ghostflare/worker exec vitest run test/navigation-suggestions.test.ts` for the URL checks.

## Visual review and limits

Independent review compared private focused Primary dialogs from equivalent 1280 × 800 Owner sessions. The title, path and group now agree, with the left edge aligned to the field. The Ghost result overlays Close and part of Save. The Worker places it inline and moves both actions down. The modal crops measured 1020 × 374 and 1020 × 458 respectively. The Worker tabs and fields sit slightly higher, the path is darker and the underline and shadow differ.

Leave layout, larger lists, icons, overflow, other roles, other schemes, request timing, 503 recovery and manual formatting of host text inside a slug open. No new endpoint, permission change or exception.

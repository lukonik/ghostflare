# G05h · Published pages in primary navigation

30 December 2026 · [#339](https://github.com/lukonik/ghostflare/issues/339) · Requires #29 through #19 · [G05](../gaps.md#g05)

**Ghost suggested the published page. The Worker offered no result.** An Owner could still add the same destination manually on either publication.

## Comparison

The pinned [suggestion hook](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/hooks/site/use-navigation-link-suggestions.ts#L135-L165) loads both indexes and keeps routable published entries. The [input](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/site/navigation/url-suggestion-input.tsx) delays the search by 150 ms. The [Worker editor](../../apps/worker/src/admin/navigation-settings.tsx) searches static links and up to 100 published posts. It has no page group. The [browser comparison](../../packages/parity/test/navigation-page-suggestion.test.ts) adapts the [navigation tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/site/navigation.acceptance.test.tsx) to a saved menu and a separate Source visitor.

Both primary menus began with Home alone. A guest received the published page and control post with their bodies and a 404 for the draft. The Owner found the distinct post first, then replaced the search with the shared page title stem. The test waited for the old result to disappear and allowed 2.5 seconds for the page option.

| Check | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Page suggestions | Only Lantern Quay Guide and its relative path | Empty |
| Draft suggestion | Absent | Absent |
| ArrowDown and Enter | Active option, then absolute local URL in the field | Unreachable |
| Save selection and click as a guest | Stored /pier-guide/ and opened the published heading | Unreachable |
| Reset to Home, enter /pier-guide/ and save | Relative destination persisted and opened the page | Same |

The manual control used a new label. A fresh settings read checked the full primary list. The guest checked the resolved link, final location and heading. Only the publication origin varies.

## Reproduction and review

Use the [workspace](../../docs/workspace.md), [pinned local reference](../../docs/reference.md), Chrome and free loopback ports 28439, 2379 and 2682. Leave PARITY_TARGET and PARITY_WORKER unset. Run on Ghost first. Build with `pnpm build`, set PARITY_WORKER to 1 and repeat. Use disposable publications. Keep the modal captures in the ignored test results directory and keep all output private.

~~~sh
pnpm parity test/navigation-page-suggestion.test.ts --mode strict
pnpm parity test/navigation-page-suggestion.test.ts --mode changed-availability
pnpm parity test/navigation-page-suggestion.test.ts --mode changed-destination
pnpm parity test/navigation-page-suggestion.test.ts
pnpm parity test/settings.test.ts test/page-uuid.test.ts
~~~

Strict mode passed on Ghost. The Worker failed only the published page availability check. Ordinary mode records that absence. Flipping the copied availability and replacing the manually saved destination with the draft path in a separate copy each failed only the intended check on both sites. The restored comparison and both adjacent controls passed on each site. Independent code review checked search readiness, the empty result, keyboard selection and both save paths.

Independent visual review compared the focused Primary URL field with the same label and query in 1280 × 800 Owner sessions. Only Ghost showed a Pages dropdown over the lower actions. The modal crops differed in height by ten pixels. The captures establish the visible state. The browser checks establish the search sequence and saved results. Keep page suggestions, spacing, larger lists, other roles and sections, visibility, icons, overflow and URL schemes open. No runtime change or exception.

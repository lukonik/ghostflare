# Primary navigation beyond one hundred posts

2 January 2027 · [#408](https://github.com/lukonik/ghostflare/issues/408) · [G05h](../gaps.md#g05) · Requires [#347](https://github.com/lukonik/ghostflare/issues/347), [#19](https://github.com/lukonik/ghostflare/issues/19), [#29](https://github.com/lukonik/ghostflare/issues/29)

**Ghost found the post on the second page by title and by slug. The Worker offered only the post on the first page. Both sites saved and opened the second post through a separately typed path.**

The [comparison](../../packages/parity/test/navigation-post-limit.test.ts) follows the [pinned hook](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/hooks/site/use-navigation-link-suggestions.ts), [input](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/site/navigation/url-suggestion-input.tsx) and [keyboard tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/site/navigation.acceptance.test.tsx). Ghost's [search index](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/search-index.js) returned both published posts and the matching draft. The hook excludes the draft. The [Worker menu](../../apps/worker/src/admin/navigation-settings.tsx) reads the first hundred published posts. Its response exactly matched the first page of the independent Admin listing. Both data requests succeeded.

## Search and selection

The Owner created 101 published posts with separate past publication dates and a matching draft. A fresh listing of 100 contained the newest control but excluded the oldest target. The next page included that target. The draft was absent from both pages and its guest URL returned 404.

| Probe | Ghost | Worker |
| --- | --- | --- |
| First page, uppercase slug or title | One Posts option with a relative path | One Posts option with an absolute same-origin URL |
| Second page, uppercase slug or title | One Posts option with a relative path | No match |
| Manual path on a fresh menu | Stored relative path and working guest link | Same |

Each negative query began with a visible match. For each available option, ArrowDown selected the option by ID and Enter put an absolute local URL into the input. Save returned 200. Independent settings reads and guest navigation confirmed the path and article heading. Leaving an unmatched form did not alter the menu.

## Review and limits

Both copied faults failed independently on each site. One flipped the second post's availability. The other replaced only the saved manual path in a copy with the draft path. Independent review confirmed both queries compare the full option list. The strict output counts two first-page path labels and one second-page availability check after the title query. Ordinary mode retains the measured option lists. The [page suggestion](G05h-navigation-pages.md) and UUID controls remain independent.

Independent visual review compared four matching strict dialog pairs at the same 1280-pixel viewport. The content-sized captures differed in height. Ghost showed the second-page match in both searches. Only the Worker included the origin on the first-page row. Its taller matching dialog kept the suggestion above the footer. The page control had the same layout difference. A private capture folder for the restored Worker run carried a different test label, so the reviewer used the matching strict captures.

The settings menus showed matching rows in slightly shorter Worker dialogs. Publication settings had a different layout. The Source desktop and phone pages looked similar, with a small vertical shift in the open phone menu. Neither set established successful hero image loading. Browser assertions checked active option and navigation separately.

This comparison does not establish behavior above the index limit, during a live update, for other roles or for off-site destinations.

## Reproduce

Use Chrome at 1280 × 800. Reserve 28468 for the main case. Use a fresh isolated Ghost 6.85.0 site per run with `PARITY_TARGET` and `PARITY_WORKER` unset. Run from the repository root. Then build with `pnpm build`, set `PARITY_WORKER=1` and repeat on disposable local Workers. Keep captures, credentials and responses private.

~~~sh
pnpm parity test/navigation-post-limit.test.ts --mode strict
pnpm parity test/navigation-post-limit.test.ts --mode changed-availability
pnpm parity test/navigation-post-limit.test.ts --mode changed-destination
pnpm parity test/navigation-post-limit.test.ts
pnpm parity test/navigation-page-suggestion.test.ts
pnpm parity test/settings.test.ts
pnpm parity test/page-uuid.test.ts
~~~

# Unavailable comment links on Source

[Phase 8.5 · #139](https://github.com/lukonik/ghostflare/issues/139) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #133 and #138.

The [comparison](../../packages/parity/test/unavailable-comment.test.ts) uses Ghost 6.85.0 with SQLite and the Worker with local D1. On Ghost, both the packaged and the [pinned Comments UI 1.6.0 builds](G15d-saved-comment.md#two-client-builds) ran against fresh publications. Each site used Source, **All members**, a public article with 32 paragraphs and a question that stayed visible. The author added a second top-level comment with no replies after the absent ID check. Staff hid and restored that comment. Its author then deleted it. A guest and a different named free subscriber opened each link and reloaded it in Chrome at 1280 × 800 and 390 × 844.

## What readers saw

All three runs kept the full article address and comment fragment, including on reload. There were 32 untouched visits per run. The test reads viewport coordinates before capturing each state. It never scrolls the page to arrange a screenshot.

| Link | Direct reader response | What both readers saw on Ghost and the revised Worker |
| --- | --- | --- |
| Absent ID | 404 | One question. The notice appeared above the invitation or comment field. Nothing was highlighted. |
| Hidden by staff | 200, hidden, null HTML | The same notice and single question. No text or highlight from the hidden comment. |
| Restored by staff | 200, published, original HTML | Two comments. Only the restored paragraph was marked. The mark disappeared. No notice. |
| Deleted by the author | 200, deleted, null HTML | The notice returned. Only the question remained. No deleted text or highlight. |

The test also checked each reader’s discussion listing and the article response. The hidden and deleted text was absent. The article still returned 200. The restored text came first under **Best**, ahead of the older question. The test verified the question’s ID and HTML separately.

## Position and review

[Ghost’s initial lookup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L241) accepts a published target. The [notice](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/content.tsx#L110) reads “The linked comment is no longer available.” The [navigation hook](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L318) asks the [scroll helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/helpers.ts#L217) to bring the discussion into view. The first scroll centered a 152px area made up of the [128px loader](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/loading.tsx#L5) plus the [24px bottom inset](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content-box.tsx#L79).

On [1978435](https://github.com/lukonik/ghostflare/commit/1978435267b3f009535d23b0faf92719dd3b1ca0), the first guest visit on desktop left the discussion 1,800.48 CSS pixels below its expected position. The [Worker](../../apps/worker/src/source/comments.js) now places the notice before the controls and scrolls after resolving the target. The [styles](../../apps/worker/src/source/comments.css) use a 47px amber notice, 720px wide on desktop and 341px on the phone. Its top sits 64px and 61px below the top of the discussion respectively. The gap to the invitation is 24px. The gap to the visible editor border is 26px.

Ghost placed the top of the discussion 76px above the viewport midpoint to within one pixel on both widths. On the first Worker fix the guest’s phone reload moved from 345.78px to 344.78px. Correcting every initial position passed the untouched visits. Independent code review flagged a risk to readers who had already scrolled farther into the discussion. A separate wheel action after the absent link captures reproduced the problem. Ghost preserved a 150px move on all four reloads. The intermediate Worker undid it on the first desktop visit. The Worker now applies the 64px edge check and corrects offsets of less than two pixels near the center on initial load. All four reading positions stayed within the two-pixel tolerance. For a restored link the test checks the paragraph midpoint within six pixels of center, as in [#138](G15d-permalink-reply.md#navigation-and-review).

Independent visual review compared all 32 pairs. Several Ghost reloads caught the [300ms row fade](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L42). The test now waits for full opacity before capture. The second review found the same eight distinct images per site across the 32 pairs. Each reload matched its opening capture. The notice, controls, question and restored highlight agreed to within about two pixels. On restored desktop links the Worker footer still starts about 50px lower. This [earlier difference](G15d-permalink-reply.md#limits) remains open. Independent code review cleared both navigation findings after the regression checks passed.

## Limits

The [reference tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/content.test.ts#L40) distinguish hidden or deleted parents that still have visible replies. [Ghost’s placeholder](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L258) replaces the parent content. The Worker assigns an ID to the row before checking publication status. When the row has a surviving answer, a link to that ID can select the placeholder. This is a source observation. Compare links to the parent and the answer separately before changing either behavior.

Other articles, off-page links, nested replies to unavailable comments, later hash changes, staff views, dark backgrounds, exact animation timing and other browsers remain outside this check. [#131](G15d-first-comment.md#whitespace-refusal) needs a maintainer decision. No exception was approved. [#45](https://github.com/lukonik/ghostflare/issues/45) remains open.

## Reproduce

Follow the [reference startup, smoke and shutdown](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [unavailable link commands](../../packages/parity/README.md#compare-unavailable-comment-links). Run the [permalink and reply checks](../../packages/parity/README.md#compare-replies-from-comment-links) in normal mode with both Ghost clients and the Worker. For adjacent tests follow the [sorting instructions](G15d-comment-sorting.md#reproduce) with `test/comment-sorting.test.ts` included in the first group. The same instructions give the commands for content, database, Worker preview, inventory, manifest and audit checks.

Both sites caught the deliberate change to the observed visibility of the notice. Restored runs passed with both Ghost clients and the Worker. The four valid link, delayed image and reply cases passed on all three builds. The adjacent runs passed 24 shared cases per site, including edits, sorting and moderation. The Worker also passed three checks for stale Portal controls, the newsletter directory and Source design. All 25 content observations agreed.

The pin, reference startup, smoke and shutdown, frozen installs, builds, typecheck and lint passed. Formatting flagged the new test while it contained temporary diagnostics. The final check passed after removing them and formatting it. The isolated client build warned about package manager settings, an engine range and Vite configuration. The Worker build warned about large chunks. All 188 database and 130 Worker tests passed. The initial serial run used a 20-second diagnostic timeout. The unconfigured preview took 5.372 seconds there and 3.657 seconds in the final serial run with a warm cache, CI mode and the default timeout.

All 224 migration checks passed. Inventory covered 10,202 paths in 69 groups. Repeated generation preserved the manifest. Removing the six operations, issue, review and evidence for #139 in memory recovered the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 665 operations and 96 files, including six operations and one comparison file for #139.

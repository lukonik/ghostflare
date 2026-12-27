# Opening a direct link to a deep reply

[Phase 8.5 · #159](https://github.com/lukonik/ghostflare/issues/159) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #137, #138, #145 and #158.

**A subscriber who opens a link to reply 5 sees that answer briefly highlighted in the middle of the screen.** The first row is an earlier answer. On desktop, [Read more replies](G15d-deep-replies.md) leads to the same address but starts at the heading without a mark.

## Browser comparison

The [shared test](../../packages/parity/test/deep-replies.test.ts) follows the [pinned permalink case](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/permalink.test.ts#L424) using saved comments. Under **All members**, two free subscribers alternate one question and six successive replies on a public Source article. The writer of reply 5 opens its link directly, waits for the highlight to fade, reloads, waits again and chooses **← Back**. The original questioner then reads the saved discussion through the members API.

The packaged and [pinned source](G15d-saved-comment.md#two-client-builds) builds of Comments UI 1.6.0 ran on Ghost 6.85.0 with SQLite before the Worker on local D1. Chrome used the same viewport and synthetic identities on each publication. The comparisons check each site's actual article URL and comment fragments. The table uses reply numbers in place of generated IDs.

| Step | 1280 × 800 | 390 × 844 |
| --- | --- | --- |
| Open the link | Replies 4–6. Only reply 5 highlighted. | Replies 3–6. Only reply 5 highlighted. |
| Wait for the mark to clear | Reply 5 stays centered with its original address. | Same position and address. |
| Reload | Same three replies. The mark on reply 5 returns and clears. | Same four replies. The mark on reply 5 returns and clears. |
| Choose ← Back | Question and replies 1–4. Center reply 4 at its own address. | Question and replies 1–3. Center reply 3 at its own address. |

All three runs agreed. Each focused view showed seven comments in the count, both return links and no main composer or sort control. Back restored the composer, sorting and continuation link without highlighting the parent. The fresh read matched all seven IDs, authors, published states and bodies. Every reply referenced the question. Replies 2–6 also identified the preceding reply.

## Position and review

The [landing check](../../packages/parity/comment-links.ts) samples the paragraph twice at a settled position in the article viewport. It allows less than six CSS pixels from center. In a diagnostic run the center of reply 5 was at 398.30px on the pinned desktop client and 400.30px on the Worker. On the phone the centers were 419.95px and 421.95px respectively. These measurements held through removal of the mark and reload. Ghost uses smooth scrolling and the Worker requests the browser default. Exact animation timing and the path to the settled position remain unchecked.

Ghost [resolves the initial link](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L317) and [selects the ancestor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/thread-graph.ts#L79) separately from the [scroll target](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L257). The [comment renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L198) restricts the mark to the target until the [timer clears it](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L965). [The Worker](../../apps/worker/src/source/comments.js) already distinguishes direct links from continuation clicks. This batch changes verification only.

Independent code review found that hidden message bodies could pass the checks for text and visible timestamps. The test now also requires each expected body to be visible. The continuation and direct link cases share these checks.

Independent visual review matched 30 captures across the three clients, two viewports and five steps. Only “The west pier.” was marked on entry and reload. Both Ghost builds looked alike. The Worker’s focused views and phone parent view were about two pixels lower. In the desktop parent view the Worker’s social links and divider were about 48–50 pixels lower, leaving the footer text below the viewport. Compare `ghost-direct-parent-1280.png` with `worker-direct-parent-1280.png`. This [earlier footer difference](G15d-deep-replies.md#browser-back-and-visual-review) remains open.

## Reproduce

Follow the [reference](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [deep reply comparison](../../packages/parity/README.md#follow-deep-replies). Run both cases with the packaged build, then the pinned build and the Worker. In changed mode, replacing the observed marked text with the ancestor’s text produced four failures per site across entry and reload. The altered continuation destination produced two more per site. The restored runs use the original observations.

For the adjacent controls use [the same 27 files as #158](G15d-deep-replies.md#reproduce) on the pinned client and the Worker. Keep `comments-api.test.ts` and `comments-browser.test.ts` in the same serial group because they share a port. Use the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce) and [Worker preview warmup](G05f-read-more.md#worker-preview-startup).

## Verification

The pin, reference startup, smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. Warnings concerned pnpm settings, a client dependency’s Node.js range, Vite imports and large Worker chunks. The 25 content comparisons agreed. All 188 database and 130 Worker tests passed. Unconfigured preview took 2.811 seconds in warmup and 2.980 seconds at the default timeout.

The 27 adjacent files ran in four groups. One Ghost case initially missed the expected desktop discussion position by 189px on reload after posting from a hidden question link. A first retry filter matched no cases. Running `pnpm parity test/unavailable-submission.test.ts -t 'subscriber posts.*hidden' --reporter=verbose` with the pinned client passed the affected case unchanged. The cause remains unconfirmed.

Across the two focused cases and the adjacent runs, 52 shared cases passed per site, including the retry. The Worker passed two more checks for deletion focus and repeated navigation during a pending read. The [late Best page comparison](G15d-pending-sort.md#late-page-decision) still asserts the separate outcomes. Neither that decision nor the [whitespace refusal](G15d-first-comment.md#whitespace-refusal) changed.

All 245 migration checks passed. Repeated generation preserved the manifest. Independent inventory review found no missing or duplicate paths among 10,202 paths in 69 groups. Removing just the five operations and associated #159 records in memory recovered the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 765 operations and 112 files. Six classification decisions remain open.

## Limits

The [guest prompt difference](G15d-deep-replies.md#guest-reply) remains open. Ghost’s [guest Reply and Like tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/reply-signin-redirect.test.ts#L4) check the popup and the return address sent to Portal. The [sign-in action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/cta-box.tsx#L29) includes the chosen comment when available. Compare these actions separately from the generic invitation, which has no comment destination.

Other link targets, branches, off-page threads, unavailable ancestors, writing from a focused view, viewport changes during a visit and other browsers remain unchecked here. The [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [late Best page](G15d-pending-sort.md#late-page-decision) and [release gate](../sessions/phase-9.md) remain open.

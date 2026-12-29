# Initial support visibility in newsletter help

[Phase 8.5 · #243](https://github.com/lukonik/ghostflare/issues/243) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 26 · Requires #10, #31, #229, #238, #239, #241 and #242.

**The support address fits on desktop once Portal finishes opening.** On the source-built client with delivery disabled, the link extended 14 pixels past the viewport during entrance. Without input, it settled 4.70 pixels inside. No application code or viewport tolerance changed.

[Batch 197](https://github.com/lukonik/ghostflare/blob/ae57217cbc54785e7f0144b901a78141702c6e0c/migration/sessions/phase-8.5.md#resume) assigned the [timing check](G16a-source-expiry.md#next-comparison) after one failure each on [source-built Portal](G16a-mailbox.md#initial-support-visibility) and [packaged Portal](G16a-source-expiry.md#initial-support-visibility). The [previous comparison](https://github.com/lukonik/ghostflare/blob/ae57217cbc54785e7f0144b901a78141702c6e0c/packages/parity/test/newsletter-help.test.ts#L265-L318) waited for fonts, then read the box once. The later screenshot disabled animations. Neither earlier run recorded geometry at the failure, so its exact cause remains unknown.

## Measurements

Each client opened `/#/portal/account/newsletters/help` in a fresh document with a free subscriber, one active newsletter, comments off and a separate owner. One publication had ordinary delivery and the other had the local disabled flag. The link had a box every time. No keyboard, pointer, scroll or screenshot action preceded the observations.

These are CSS pixels in the 1280 × 800 viewport. The first read captured the DOM rectangle, transform and animation clock together. The following Playwright box could be slightly later in the same animation. The two bottom columns show both readings.

| Client and delivery | Popup at first read | Vertical shift | DOM bottom | Playwright bottom | Settled bottom |
| --- | --- | ---: | ---: | ---: | ---: |
| Packaged, ordinary | Running at 233.28 ms | 0.27 | 795.56 | 795.36 | 795.30 |
| Packaged, disabled | Finished | 0 | 795.30 | 795.30 | 795.30 |
| Source-built, ordinary | Running at 133.34 ms | 13.52 | 808.82 | 807.11 | 795.30 |
| Source-built, disabled | Running at 108.32 ms | 18.70 | 813.99 | 814.00 | 795.30 |
| Worker, both states | No animation | 0 | 795.55 | 795.55 | 795.55 |

The following edges held for both delivery states. Each link was 20 pixels tall throughout. The first top edge equals the corresponding bottom minus 20. Neither the horizontal edges nor scroll changed. The Ghost frame started at (0, 0) and filled the viewport. The Worker used a native dialog in the main document.

| Client | Viewport | Left | Top after entrance | Right | Bottom after entrance | Wrapper or dialog scroll (x, y) | Initial focus |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- |
| Both Ghost clients | 1280 × 800 | 704.22 | 775.30 | 826.17 | 795.30 | (0, 2) | Popup |
| Worker | 1280 × 800 | 704.22 | 775.55 | 826.17 | 795.55 | (0, 0) | Dialog |
| Both Ghost clients | 390 × 844 | 177.88 | 877.84 | 299.83 | 897.84 | (0, 0) | Outside |
| Worker | 390 × 844 | 177.88 | 878.09 | 299.83 | 898.09 | (0, 0) | Dialog |

The [large popup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/popup-modal.jsx#L234-L274) uses a [250 ms entrance](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/frame.styles.ts#L344-L452). Replaying the actual desktop animation at 1% on both clients moved the box to **805.30–825.30** vertically. Finishing returned it to **775.30–795.30** with zero translation. The [phone entrance](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/frame.styles.ts#L1154-L1161) changes opacity. All four first phone samples were running, between 108 and 192 ms. At first read, 1% replay and completion, translation was zero and the edges stayed fixed. The [Worker dialog](../../apps/worker/src/members/portal.css#L479-L500) had no transform or entrance at either width. Its quarter-pixel vertical difference remains recorded.

## Comparison and controls

The [shared visit](../../packages/parity/test/newsletter-help.test.ts) still samples initial focus before waiting. After fonts are ready, the [helper](../../packages/parity/portal-fixture.ts) waits only for the enclosing Portal popup’s own finite `popup` or `popup-mobile` animation to finish, if present. It checks for one visible, measurable link and compares the Playwright box with all four edges of the top-level viewport once. The disabled-email explanation uses the same completion point for its heading position. Changed mode inverts the observed fit. Only the later keyboard checks allow scrolling to finish after focus moves.

Independent code review found that a fully transparent link could retain its box and accept keyboard focus. The helper now checks CSS visibility and opacity after entrance. The [isolated Chrome tests](../../packages/parity/test/fixtures/help-support.test.ts) cover a transient 30-pixel offset, exact contact with the bottom edge, one-pixel clipping at each edge, zero width, display, visibility, opacity and removal. A missing link cannot pass as an offscreen link.

In separate disposable disabled desktop visits on both Ghost clients, restarting the real entrance at 1% returned a bottom of 825.30 before the helper and a passing fit after it. On all three clients, moving the settled link down to a bottom of exactly 801 failed the fit check. Restoring its position passed. Hiding it with each of the three CSS controls and removing it each failed independently.

## Reproduce

Use the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md) commands. Start fresh local Ghost 6.85.0 publications with SQLite, Source 1.7.7 and [both Portal 2.72.0 clients](../../packages/parity/README.md#confirm-an-email-change-after-editing-a-name) separately, then the local Worker with D1. Use isolated inboxes, no provider and no provider record. Keep mail, signed responses, credentials, links, logs and images private.

1. Run [the fixture and direct help comparisons](../../packages/parity/README.md#open-newsletter-help-directly), including the [disabled-email explanation](../../packages/parity/README.md#open-disabled-email-help-directly). Use both modes of `pnpm parity test/newsletter-help.test.ts --reporter=verbose` with ports 3019–3020 and 3033–3034 free. Add `--mode changed` first, then repeat without it.
2. For the timing study, use a disposable copy of the test filtered to `-t "Single newsletter help"`. Immediately after the width and lines checks, read the link’s `getBoundingClientRect()`, window dimensions, frame origin, wrapper scroll offsets, computed popup transform and CSS animation name, state and current time together inside the frame. Read `support.boundingBox()` separately. Repeat after the popup’s animation finishes. On the Worker use the dialog and main document.
3. For controlled replay on Ghost, set the closest `.gh-portal-popup-container` animation name to `none`, read its offset width and remove the override. Pause the restarted CSS animation and set `currentTime` to 2.5 ms. Record the same values. Resume, await `finished` and measure again. For the live helper check, restart at 2.5 ms and let it run. After settling, apply relative positioning to the link with a top offset of `801 - link.getBoundingClientRect().bottom` on desktop. Check and remove the override before the hidden and missing controls. Discard the publication.
4. Repeat the [direct expiry, welcome and adjacent groups](G16a-source-expiry.md#reproduce) in normal mode. Include the [local mailbox](G16a-mailbox.md#reproduce-the-comparisons), [content and inventory](G16a-single-retry.md#reproduce) and [serial Worker checks](G05f-read-more.md#worker-preview-startup).

## Verification and review

Each client detected the same 426 deliberate changes. These include the measured initial fit in all eight visits. The four ordinary help visits detected 67 changes each. The disabled-email explanation detected 40 on each desktop visit and 39 on each phone visit. All eight restored visits passed per client. Independent code review rechecked the visibility guard and the three disposable probes.

The heading still spans 504 pixels on one line or 334 on two lines on the phone. On direct help the first action inside is Close, followed by account settings and support. From Account Home the shortcut retains Back. On the [disabled-email explanation](G16a-disabled-help.md), support precedes the credit. Both paths preserve identity, newsletter choice, comment preference, delivery state, staff isolation and both inboxes without a write. The [phone Escape difference](G16a-disabled-help.md#phone-dismissal) remains open.

Matching by file and test name across attempts gave 141 shared passes in 42 files on packaged Ghost and the Worker, plus ten Worker cases. All 80 source-built Portal cases in 13 files passed on the other two clients. These counts exclude fixture tests, probes and deliberate failures. The [delivery visits](G16a-restore-network.md) covered HTTP 500 and connection reset recovery. All four Worker reader changes passed. The earlier mobile expiry, newsletter progress, signup and confirmation failures did not recur. Retain the open discussion outcomes on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision).

One packaged Ghost tier-access case could not start because another fixture held port 2373. After the competing groups finished, both cases passed unchanged with `pnpm parity test/tier-access.test.ts --reporter=verbose`. Run groups using the default ports separately. After the visibility guard was added, the packaged repeat detected all 426 changes again, passed all eight visits and produced the same 54 images byte for byte.

The reference pin, startup, smoke check and shutdown passed. Frozen installs and builds passed for the workspace and both source-built clients. Vite warned about chunk sizes. The isolated builds reported workspace setting, engine and configuration loader warnings. Type checking, lint, formatting, 13 local fixture tests, 25 content comparisons, 196 database tests and 172 Worker tests passed. With the [offline setup](G05f-read-more.md#worker-preview-startup), the unconfigured preview passed at the default timeout in 2.660 seconds alone and 3.016 seconds in the serial suite. Account-switch and address reassignment safeguards passed.

All 396 migration checks passed. Independent inventory review verified the assignment in `clients/portal`. Removing #243’s issue, evidence and review in memory recovered the previous manifest exactly. Two generations retained identical bytes with 10,202 paths, 69 groups, six pending decisions and 1,918 operations. The historical audit retains 359 operations, 37 scenarios, 66 files and 95 proposals. Remediation adds 1,559 operations and 146 comparison files. The fixture extends an existing comparison without adding an upstream operation or publication comparison.

### Visual review and limits

The fresh captures formed 52 matched sets of three plus two Ghost-only phone Escape pairs. All 54 Ghost pairs matched byte for byte. Independent visual review compared both direct screens at first display and with support focused at both widths. For those scenes, the two delivery settings matched by hash within each client. The reviewer also sampled keyboard opening from Account Home, the disabled phone account and the phone credit. The phone explanation at first display was byte-identical on all three clients.

Support remained fully in view after focus. The Worker scrolled about 40 pixels less in [phone newsletter help](G16a-direct-help.md#review-and-limits) and the [desktop explanation](G16a-disabled-help.md#review). The desktop backdrop and credit, type weight, about two pixels of vertical placement after opening help with Enter and the phone account icon and spacing still differ. Keep these differences and initial phone focus open. The check covers viewport geometry and CSS visibility. It does not establish absence of occlusion by other content, spoken feedback or touch-only dismissal. No exception was approved.

## Named greetings

[Direct sign-in](G16a-source-welcome.md) covered an unnamed reader. The [pinned profile](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/utils.js#L30-L41) takes the first space-delimited name. The [sign-in notification](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/notification.jsx#L49-L60) uses it when present. The [Worker profile](../../apps/worker/src/members/preferences.ts#L138-L144) also computes a first name, while [Source](../../apps/worker/src/source/source.js#L70) uses the generic greeting. This is a source finding.

Under [G16a](../audit/follow-ups.md#g16--account-and-subscription-screens), after #10, #31, #215, #218, #240, #241, #242 and #243, compare returning by direct sign-in code with a saved multi-word name at both widths. Retain the unnamed control. Check the greeting, safe text rendering, manual and automatic dismissal, query cleanup, reload, member and staff isolation, signed identity, preferences and both inboxes. Keep the name out of shared responses and check a guest after the member visit. Compare both Ghost clients before the Worker. Keep the [Account Home label](G16a-email-name.md#account-home-label), other notification types, naming edge cases, real delivery, replay and billing separate. Leave #45 open.

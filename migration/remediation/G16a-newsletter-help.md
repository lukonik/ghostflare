# Newsletter help from Account Home

[Phase 8.5 · #231](https://github.com/lukonik/ghostflare/issues/231) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 23 · Requires #10, #31, #34, #35, #208, #209, #210, #211, #212, #221, #223, #228, #229 and #230.

[Batch 185](https://github.com/lukonik/ghostflare/blob/ba0b70e2d601c9a8937250385b331977fba40cc9/migration/sessions/phase-8.5.md#resume) assigned the [missing shortcut](G16a-email-restore.md#single-newsletter-help) below **Subscribed**. Each visit used a separate publication with one active newsletter, comments off, a free subscriber, an independent owner, local mail and no mail provider or provider record. For disabled delivery the fixture set only the existing disabled flag after signup.

## What the subscriber sees

**Both subscribers can ask for help.** In the [browser comparison](../../packages/parity/test/newsletter-help.test.ts), the selected newsletter switch and **Not receiving emails?** appear with either delivery status. The subscriber with disabled email also sees **Emails → Manage** with a warning. The warning omits “currently” at 390 pixels. On the original Worker the selected switch and warning behaved as expected but the shortcut was missing in all four visits.

| Action | Ghost 6.85.0 with both Portal clients and the corrected Worker |
| --- | --- |
| Click **Not receiving emails?** | Help opens with the subscriber’s active address. The browser stays at `#/portal/account`. |
| Choose **Back** | Account Home shows the same delivery status, shortcut and selected switch. |
| Tab from the switch and press Enter at 1280 pixels or Space at 390 pixels | The shortcut receives focus and opens the same help page. The first Tab there reaches Back. |
| Choose **Back** and reopen Account Home on a fresh page | The choices and status still match their starting values. No member writes occurred. |

At setup, after each return and after reopening, the member profile and Admin listing agreed on the UUID, address, free status, newsletter ID and name, empty subscriptions and delivery status. The stored comment notification preference stayed on even though the publication had comments off. Admin retained the member ID and `subscribed: true`. The legacy member profile field remained false. The signed member identity continued to match the address. The reader received 403 on the staff profile. The owner retained staff access and had no member session. Neither inbox gained mail. Only recipients and actions were compared.

## From source to Worker

- [AccountActions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/components/account-actions.tsx#L23-L37) evaluates the warning and newsletter row independently. [hasMemberGotEmailSuppression](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/helpers.js#L716-L721) returns the object. This object exists even when its suppressed field is false. The [Worker](../../apps/worker/src/members/account.tsx) checks the object and active subscription for the shortcut, and the flag for the warning.
- [EmailNewsletterAction](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/components/email-newsletter-action.tsx#L23-L58) ignores a child’s keystrokes and stops the shortcut click from reaching the row. The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/unit/components/pages/AccountHomePage/email-newsletter-action.test.tsx#L18-L74) cover the pressed state and keyboard use. The Worker uses two sibling buttons. The [row styling](../../apps/worker/src/members/portal.css) keeps the switch clickable across the row and puts [help below the label](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/email-suppressed-page.css#L22-L25).
- Ghost [remembers the previous page](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L25-L36). [Help](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/email-receiving-faq.tsx#L21-L54) shows the current member address and uses that origin for Back. The [Worker](../../apps/worker/src/members/portal.tsx) keeps Account Home as the destination for the shortcut. The [preferences and profile visits](G15d-portal-help.md) have their own return paths.

## Reproduce

Run the [reference checks](../../docs/reference.md) and [workspace checks](../../docs/workspace.md). Follow the [single-newsletter comparison](../../packages/parity/README.md#open-help-from-the-single-newsletter) on Ghost 6.85.0 with SQLite, Source 1.7.7 and packaged and source-built Portal 2.72.0, then the local Worker with D1. Keep credentials, codes, messages, links, signed responses, logs and captures private.

For the failure, build [ba0b70e](https://github.com/lukonik/ghostflare/commit/ba0b70e2d601c9a8937250385b331977fba40cc9) in a disposable checkout. Add only this revision’s `packages/parity/test/newsletter-help.test.ts`. Set `PARITY_WORKER=1` and run `pnpm parity test/newsletter-help.test.ts --reporter=verbose`. Expect the missing shortcut before any help action. Repeat the [delivery comparison](../../packages/parity/README.md#compare-account-home-with-disabled-email) and [adjacent checks](G16a-email-restore.md#reproduce), including [serial Worker startup](G05f-read-more.md#worker-preview-startup).

## Verification and review

Each client detected 31 deliberate changes per visit. At four stages the test checks six observations. These cover the switch, warning, shortcut, suppression state in each API and the combined inboxes. Opening help twice adds six more observations of the heading, address and fragment. The final check detects an unexpected member write. Each client caught all 124 changes and passed the four restored visits.

Both Ghost clients also passed all seven [delivery visits](G16a-email-restore.md). The Worker passed those seven and the two-reader focus check. The adjacent runs covered **96 shared cases across 33 files**, matched by file and test name, plus six Worker cases. The source-built Portal passed 30 corresponding cases. The adjacent Worker runs started on the implementation before the final outline change. The updated build passed the four shortcut visits and both [help](../../packages/parity/test/portal-help.test.ts) and [support](../../packages/parity/test/portal-support.test.ts) comparisons.

Two retries matter for reproduction.

- Both Ghost clients tried to use port 2996 at the same time. Four packaged-client cases stopped during startup. Run [sign-out before confirmation](../../packages/parity/README.md#sign-out-before-confirming-a-new-email) separately for each client. All four cases passed on the retry and on the other two clients. The [earlier unsuccessful confirmation](G16a-email-pending-signout.md#verification-and-limits) did not recur. Its cause and the separate mailbox decoding observation remain open.
- The [Worker newsletter check](../../packages/parity/test/newsletter-delivery.test.ts#L333-L357) saw “Email submitted” without “2 of 2 recipients processed.” after an Admin reload. The status API had already reported two completed recipients. The [editor](../../apps/worker/src/admin/editor/newsletter-delivery.tsx#L78-L83) can derive the label from the post before the status query supplies progress. Both audience cases passed unchanged on the isolated build and again on the final checkout build. The timing of that read remains open. This test uses only a loopback receiver.

The reference pin, startup, smoke check and shutdown passed. Frozen installation, builds, type checking, lint and formatting passed. The upstream client installs warned about the i18next-parser Node engine and Vite warned about chunk sizes. All 196 database tests, 171 Worker tests, 25 content comparisons and 383 migration checks passed. The final checkout build passed all four shortcut visits. The unconfigured preview passed alone and in the serial suite at the default timeout. Inventory, manifest regeneration and the audit index verified 10,202 paths in 69 groups with six decisions pending.

### Visual review

Independent review compared 24 sets of three captures in `test-results/newsletter-help/`. The two Ghost clients agreed. The switch, shortcut, warning, help address and Back destination agreed on the first corrected Worker. The keyboard captures showed one further difference. In `help-Enter-ordinary-1280` and `help-Space-disabled-390` the Worker drew a dark outline around the entire help dialog. Opening help by mouse did not draw it.

The [added check](../../packages/parity/test/newsletter-help.test.ts) passed on both Ghost clients and failed on all four first-build Worker visits. The focused element’s outline style was `auto` on the Worker and `none` on Ghost. The [pinned popup style](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/frame.styles.ts#L369-L373) omits that outline. The [Worker style](../../apps/worker/src/members/portal.css) now targets only the focused dialog containing help. All four visits passed after detecting all 124 altered results again. In every keyboard visit the first Tab reached Back with visible focus.

The reviewer rechecked the four keyboard views and confirmed the outline was gone. Account Home still differs in icon size, typography and row spacing. In `initial-disabled-390` the Worker’s newsletter row starts about eight pixels lower. The [existing help layout](G15d-portal-support.md#visual-review) remains narrower and denser on desktop, with shorter instructions. At 390 pixels its heading fits on one line while Ghost uses two. These captures do not establish spoken output, wider keyboard order or exact timing.

### Inventory and limits

Independent code review checked the two buttons, delivery and subscription conditions and Back destinations. Independent inventory review mapped seven ports to seven pinned paths. Removing #231 from the [manifest](../manifest.json) restores the full prior manifest. That file contains 1,829 operations, of which 359 are historical. This corrects the [#230 report](G16a-email-restore.md#verification-and-review) count of 1,468 remediation operations to **1,470**. With #231 the total is 1,836, including 1,477 remediation operations. The [audit](../audit/remediation.mjs) preserves 66 historical comparison files and tracks 144 additional files.

The adjacent discussion checks retain the open decisions on [whitespace refusal in #131](G15d-first-comment.md#whitespace-refusal), [the late Best page in #155](G15d-pending-sort.md#late-page-decision) and [the unsaved edit in #169](G15d-reply-draft.md#draft-loss-decision). Keep newsletter edits and switch edge clicks, direct help, other navigation, support actions, paid accounts, provider removal, Admin changes and actual delivery separate. No exception has been approved.

## Single-newsletter restoration

[The previous restoration comparison](G16a-email-restore.md#what-the-subscriber-sees) used two newsletters and enabled comments. [Ghost chooses another destination](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/email-suppressed-page.tsx#L20-L36) when neither condition holds. This branch remains unverified.

For [G16a](../audit/follow-ups.md#g16--account-and-subscription-screens), after #10, #31, #34, #35, #208–212, #221, #223 and #228–231, compare Back with **Re-enable emails** from Manage for a free subscriber to the sole newsletter with comments off and local delivery disabled. Use separate publications without a provider or provider record. Check both widths on both Ghost clients first and then the Worker. Compare the request, refresh, destination, notice or its absence, warning, switch, shortcut, reopening, member and Admin reads, identity, preferences, independent owner and both inboxes. Keep other writes, provider records, actual delivery and direct help separate. Leave #45 open.

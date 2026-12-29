# Retrying a refused newsletter opt-out

[Phase 8.5 · #234](https://github.com/lukonik/ghostflare/issues/234) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 23 · Requires #10, #31, #34, #35, #208–212, #219, #221, #223 and #228–233.

[Batch 188](https://github.com/lukonik/ghostflare/blob/45b77f29c73e7af0e13f5bf1c728f95b3ed9c39e/migration/sessions/phase-8.5.md#resume) assigned [recovery after a refused change](G16a-single-consent.md#recovery-after-a-refused-change). The comparison uses one newsletter, comments off and an independent owner. After a free subscriber signs up, only the local delivery flag changes. No mail provider or provider suppression record is configured.

## What the reader sees

**A refused opt-out leaves the newsletter selected.** Account Home still shows **Subscribed**, **Not receiving emails?**, the delivery warning and **Manage**. Closing the error does not retry the edit. The reader can activate **Email newsletter** again to save the change.

| Step | Both Ghost 6.85.0 clients and the corrected Worker |
| --- | --- |
| Press Enter at 1280 pixels or Space at 390 | The browser intercepts one `PUT /members/api/member/` with `{"newsletters":[]}` and returns a local 500 before it reaches the publication. **Failed to update newsletter settings** appears with a warning icon and a close button. No success message appears. The row keeps visible keyboard focus. |
| Dismiss the error | On desktop, clicking **Close notification** removes the popup and focus leaves the row. On mobile, the popup disappears on its own and the row keeps focus. The newsletter stays selected. Dismissal triggers no profile refresh or write. |
| Retry with the same key | The second PUT carries the same empty list. The local server returns 200 and the row retains visible keyboard focus. **Unsubscribed** replaces **Subscribed**. Help disappears without a confirmation or profile refresh. Delivery stays disabled. |
| Reopen Account Home | The switch remains off. The warning and **Manage** are still present. Neither the notice nor the help shortcut returns. |

Member and Admin reads agreed before the refusal, after dismissal, after retry and after reopening. The active newsletter list went from one to zero only after the retry. Admin’s `subscribed` followed the active list. The legacy member field stayed false. Suppression stayed true with null info. The Admin ID, member UUID, signed identity, active address, free status, empty paid subscriptions and enabled comment notifications were unchanged. The reader received 403 for the staff profile. The owner retained staff access without a member session. Neither inbox gained a message.

## How the change works

The pinned [single switch](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/components/email-newsletter-action.tsx#L14-L60) sends the empty selection without a success message. The [member client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L375-L414) rejects an unsuccessful response. The [preference action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L759-L813) leaves the saved member in place and asks for a closeable error. The [upstream test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/email-subscriptions-flow.test.jsx#L219-L249) mocks a rejected update on the separate preferences screen. The local 500 exercises this failure path from Account Home. It establishes how the browser handles refusal and leaves server failure and rollback behavior untested.

On the [starting Worker](https://github.com/lukonik/ghostflare/commit/45b77f29c73e7af0e13f5bf1c728f95b3ed9c39e), both widths timed out waiting for the popup. The inline error had no dismissal control. A focus refresh after a different reader signed in showed that reader the original error. The 17 earlier delivery visits passed.

The [corrected Portal](../../apps/worker/src/members/portal.tsx) uses the timed account notice for a failed newsletter edit on Account Home. The error gets an alert role, [warning triangle](../../apps/worker/src/members/email-notice.css) and close button. Only an expired sign-in offers a sign-in retry link. A change of UUID or address on focus clears the newsletter error. The existing busy guard, reader precondition, session checks and separate preferences screen remain in place. No server or database change was needed.

## Reproduce

Use the [reference pin and smoke check](../../docs/reference.md), [workspace commands](../../docs/workspace.md) and [three-client comparison](../../packages/parity/README.md#retry-a-refused-newsletter-change). Use Ghost 6.85.0 with SQLite, Source 1.7.7 and both Portal 2.72.0 clients separately, then the local Worker with D1. Leave the fixture ports free. Keep messages, links, codes, credentials, signed responses, logs and screenshots private.

To reproduce the regression, export `45b77f2` to a disposable checkout. Add only this revision’s [delivery comparison](../../packages/parity/test/email-disabled.test.ts), install with the frozen lockfile and build there. Set `PARITY_WORKER=1` and run the following command. Repeat on the corrected build.

```sh
pnpm parity test/email-disabled.test.ts -t 'single-retry-|A focus refresh' --reporter=verbose
```

For the full check, run the [delivery file](../../packages/parity/README.md#compare-account-home-with-disabled-email) in changed and restored modes, the [help visits](../../packages/parity/README.md#open-help-from-the-single-newsletter) and the [adjacent account comparisons](G16a-email-restore.md#reproduce). Include the [serial preview check](G05f-read-more.md#worker-preview-startup) and the following commands from the workspace root.

```sh
pnpm --filter @ghostflare/database test --maxWorkers=1
pnpm parity test/content-newsletters.test.ts --reporter=verbose
node migration/inventory/generate.mjs --details
node migration/manifest/generate.mjs
node migration/audit/check.mjs --release
node migration/audit/content.mjs
node --test migration/inventory/generate.test.mjs migration/manifest/generate.test.mjs migration/manifest/graph.test.mjs migration/audit/remediation.test.mjs
```

## Verification and review

Each Portal client and the Worker caught 42 altered observations per retry visit. The Worker caught five more across three reader changes. Independent code review found that the shared reader-change setup waited for the restoration notice, allowing it to appear late. Restored the immediate visibility check when the reader returns to Account Home. Only the refusal case waits for an error. All three reader-change checks passed.

| Client | Deliberate changes detected in the delivery file | Restored delivery visits | Help visits |
| --- | --- | --- | --- |
| Packaged Portal | 530 | 17 | 4 |
| Source-built Portal | 530 | 17 | 4 |
| Local Worker | 535 | 20 | 4 |

The altered results exist only in memory. The earlier delivery visits ran separately from the new tests. The first corrected Worker passed all five new and reader-change cases. After adjusting the popup styles, a clean export with the same final source and tests passed the five again and detected all 89 changes. The other Worker comparisons ran before the last styling adjustment, which applies only to the error on Account Home.

The adjacent runs matched 96 cases by file and name across 33 files, plus six Worker cases and 30 corresponding source-built Portal cases across nine files. Both publications also passed the separate Content directory comparison. The [mobile expiry timeout](G16a-single-consent.md#verification), [signup failure](G16a-single-restore.md#verification) and [unsuccessful confirmation](G16a-email-pending-signout.md#verification-and-limits) did not recur. Their causes and the separate [mailbox decoding observation](../../packages/parity/staff-mail.ts#L245-L255) remain open. The comparisons retained the separate outcomes for [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision).

**Timeouts during concurrent checks.** The parallel database run passed 193 tests. The custom credential, author migration and 10,000-post search tests hit the five-second timeout. All 196 passed serially. In the first serial Worker run against an isolated build, 170 tests passed. The overlapping scheduled webhook and unconfigured preview tests also exceeded five seconds while other checks ran. After reducing the load, their two files passed together on the final build, then all 172 Worker tests passed serially at the original timeout. The webhook took 2.499 seconds and the preview 4.798 seconds in the focused run. They took 1.913 and 2.554 seconds in the full run. The timings do not establish a unique cause.

The Ghost pin, startup, smoke check and shutdown passed. Frozen installs, builds, type checking, lint, formatting and 25 content observations passed. Upstream builds warned about pnpm settings, the Node engine range for i18next-parser and future Vite config loading. Vite also warned about large chunks.

Independent inventory review matched six ports to six pinned Portal paths. Removing #234 restored the earlier manifest with 1,852 operations. Repeated generation retained 10,202 paths, 69 groups and six pending decisions. All 387 migration tests passed. Release coverage matched all 95 proposals. The audit retains 359 historical operations, 37 scenarios and 66 comparison files. Remediation adds 1,499 operations and 144 files.

## Visual review and limits

The reviewer compared ten sets of three private captures. The packaged and source-built Ghost clients gave identical images for all ten views. The runs used different bundles, verified by distinct local file digests and separate invocations. The pink row outline remained visible with the error, after automatic dismissal and after the retry. It disappeared after manual dismissal and reopening.

The first Worker popup was about two pixels shorter, with wider text and a darker close icon. The [scoped style](../../apps/worker/src/members/email-notice.css) uses the system font and spacing of the delivery confirmation, with the error icon and dismissal control in the same positions. The reviewer rechecked the ten final Worker captures against both Ghost sets and confirmed matching text width, height and close icon tone. The Worker draws a triangular warning in CSS. Ghost uses a rounded SVG in a slightly different red.

The [Ghost popup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/popup-notification.jsx#L106-L121) starts its [400 ms exit animation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/notification.styles.ts#L38-L40) after 2.6 seconds. The Worker removes the notice after three seconds without that animation. The check covers dismissal and focus, leaving precise timing and animation open. Keep the [other visual differences](G16a-single-consent.md#visual-review-and-limits), touch, overlapping or delayed requests, other edits, provider removal and actual delivery separate. No exception was approved.

## Refused delivery restoration

The [suppression action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L815-L841) also requests a closeable error when the removal fails. The [disabled email screen](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/email-suppressed-page.tsx#L13-L36) calls Back on failure. Its [component test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/unit/components/pages/email-suppressed-page.test.tsx#L23-L29) checks the action. The Worker currently sets an inline error. The visible result and recovery still need a browser comparison.

For [G16a](../audit/follow-ups.md#g16--account-and-subscription-screens), after #10, #31, #34, #35, #208–212, #219, #221, #223 and #228–234, repeat the single-newsletter fixture with the reader subscribed and delivery disabled. Refuse the first **Re-enable emails** DELETE locally before it reaches the server. Compare the return screen, warning, help, selection, notice, focus and dismissal. Retry once at the local endpoint. Verify the request sequence, fresh account, both APIs, identities, preferences and inboxes after refusal, success and reopening. Compare both Ghost clients at both widths first, then the Worker. Keep failed profile refresh after a successful DELETE, other edits, delayed and overlapping requests, providers, actual delivery and #45 separate.

# Preserve action links in the local mailbox

[Phase 8.5 · #241](https://github.com/lukonik/ghostflare/issues/241) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 3, 17, 20 and 26 · Requires #10, #31, #212, #215, #221, #222, #232 and #240.

**The test receiver could corrupt a valid link before the browser followed it.** [Batch 195](https://github.com/lukonik/ghostflare/blob/ab7db897b011f4903a954c527dc489ed43ab0ba7/migration/sessions/phase-8.5.md#resume) assigned a separate check after [three unsuccessful redirects](G16a-source-welcome.md#local-mailbox-decoding). No failed message was retained. The synthetic failures below establish a fixture defect. The reasons for those redirects remain unknown.

## What changed

[Ghost builds the member URL](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-config-provider.js#L57-L68) with a token, action and optional referrer and verification reference. The [plain sign-in message](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/api.js#L190-L201) can include a six-digit code. Both [staff invitation templates](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/invites/invites.ts#L139-L172) use an encoded path segment and a trailing slash. These messages reach the local receiver over SMTP. The Worker sends [member](../../apps/worker/src/members/index.ts#L254-L312) and [staff](../../apps/worker/src/auth/invites.ts#L98-L107) messages as JSON with plain text.

The [old receiver](https://github.com/lukonik/ghostflare/blob/ab7db897b011f4903a954c527dc489ed43ab0ba7/packages/parity/staff-mail.ts#L241-L259) searched the entire SMTP body for base64, then applied quoted-printable substitutions to everything, including Worker text. Where a query value started with `3D`, those characters and the preceding equals sign looked like a quoted-printable escape. The shortened value could still be nonempty and retain the expected action. A decoded base64 part without a final newline could also acquire the closing delimiter.

The [SMTP receiver](../../packages/parity/staff-mail.ts#L249-L365) now uses the outer headers, unfolds continued fields and separates the parts before decoding. It handles unencoded text, base64 and quoted-printable, including soft wraps and hex escapes. Only HTML parts get the ampersand substitution. The [Worker path](../../packages/parity/staff-mail.ts#L447-L459) goes straight to text extraction. Neither path rebuilds or normalizes a URL. The [browser checks](../../packages/parity/member-helpers.ts#L43-L78), [sign-in code checks](../../packages/parity/portal-code.ts#L46-L60), sender and authentication logic are unchanged.

## Fixture tests and review

Run `pnpm parity test/fixtures/staff-mail.test.ts --reporter=verbose` from the workspace root after the [frozen install](../../docs/workspace.md). The [ten tests](../../packages/parity/test/fixtures/staff-mail.test.ts) use synthetic messages on local ephemeral ports. For the before check, use a disposable copy of this test and the receiver at `ab7db89`. Expose the same unbound SMTP server to the test by applying only the factory extraction from this change. Leave the old header handling, body accumulation and decoder intact.

| Input | Before | After |
| --- | --- | --- |
| Plain JSON and SMTP without transfer headers | Shortened values and joined text after a trailing equals sign | Exact query, literal ampersand text and line ending preserved |
| 7bit, 8bit and folded base64 signup messages | The first two encodings lost characters and the top-level base64 message yielded no link | All three retained the exact link, leading zeros in the code and the invitation path |
| Base64 message ending at a multipart boundary | The link included the closing boundary | Exact link without an extra character |
| Nested parts with a folded boundary, different transfer encodings and decoys | The receiver selected a link from the preamble | Only the text and HTML bodies supplied actions |
| HTML with wrapped quoted-printable text and a dot-stuffed plain continuation in a separate message | The HTML query failed to decode and the wrapped URL gained a dot | Both URLs matched exactly |
| A link at the end of a full or oversized message | The receiver accepted the line that crossed the limit | Exactly 64,000 characters including normalized newlines passed. Overflow kept the envelope without an action. |

All ten failed on the old decoder and passed on the corrected receiver. Independent code review reproduced the extra dot from SMTP transport escaping. The first size correction could also cut through a link. Both issues failed their new checks before the corrections. The receiver now removes one doubled leading dot before joining wrapped lines and discards the entire body on overflow.

On the final receiver the reviewer also checked every pair of leading characters from the 64-character URL-safe alphabet with dummy signup and email-change values. The 7bit, base64 and quoted-printable cases preserved 24,576 of 24,576 links. A message after an oversized one on the same connection was read normally.

The receiver is scoped to local Nodemailer text and HTML, up to eight multipart levels. It skips attachments, unknown transfer encodings and incomplete final multipart sections. It does not validate malformed base64, implement arbitrary character sets or test delivery by a real provider. Never publish mailbox contents, codes, links, credentials, signed responses, logs or captures.

## Reproduce the comparisons

Use the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md) checks. Use fresh Ghost 6.85.0 publications with SQLite, Source 1.7.7 and [each Portal 2.72.0 client](../../packages/parity/README.md#confirm-an-email-change-after-editing-a-name), then the built Worker with local D1. Leave `PARITY_TARGET` unset. Run the two Ghost clients separately on shared ports.

- Repeat the [direct welcome](../../packages/parity/README.md#check-the-welcome-after-direct-sign-in) in changed and normal modes on all three clients. On packaged Ghost and the Worker also run `pnpm parity test/staff-invites.test.ts --mode changed --reporter=verbose` and repeat without `--mode changed`.
- On all three clients run the [single-browser return](../../packages/parity/README.md#sign-out-after-confirming-a-new-email), [intervening edits and sign-out](G16a-email-pending-signout.md#reproduce), [second browser](G16a-email-browsers.md#reproduce), [expiry](G16a-code-expiry.md#reproduce), [delivery and help](G16a-source-welcome.md#reproduce) files in normal mode.
- On packaged Ghost and the Worker repeat the [adjacent groups](G16a-email-signout.md#reproduce), [roles and access](G16a-browser-signout.md#reproduce), [audience checks](G16a-email-disabled.md#reproduce), [content and inventory checks](G16a-single-retry.md#reproduce) and [serial preview checks](G05f-read-more.md#worker-preview-startup). Include `test/staff-session.test.ts`, `test/staff-guards.test.ts` and `test/authors.test.ts`.

## Verification

Both Ghost clients and the Worker detected the same 25 altered observations in each of the four direct sign-in visits. All four normal visits passed on each client. On packaged Ghost and the Worker, substituting 200 for the contributor's 403 failed **Contributor publishes a draft** as expected. The unchanged invitation, acceptance, permission change and member isolation checks passed on both.

Independent visual review compared 12 sets of three Source captures. The welcome, dismissal and reload states agreed. The [known menu and footer differences](G16a-source-welcome.md#review) remain. The captures do not establish keyboard focus. The staff invitation and acceptance captures matched in dimensions. Their visual content was not compared.

Matching by file and test name across attempts gave 137 shared passes in 41 files on packaged Ghost and the Worker. The Worker passed ten additional cases. All 76 cases in the 12 files repeated with source-built Portal matched passing cases on both other clients. These totals count each case once and exclude the altered runs and ten fixture tests. The two newsletter audience files were filtered to the named cases in the [audience checks](G16a-email-disabled.md#reproduce).

The original signup, sign-out and opt-out confirmations succeeded. The earlier [mobile expiry and newsletter timing failures](G16a-restore-refresh.md#verification) did not recur. The delivery cases included the HTTP 500 and connection reset, plus four Worker checks against transferring controls or notices to another reader. The discussion comparisons retain separate outcomes on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision). No exception was approved.

The frozen installs, builds, reference smoke check, type checking, lint and formatting passed. The 196 database tests and 172 Worker tests passed serially, including the unconfigured preview at its default timeout. All 25 content observations and 394 migration checks passed. Two generations of the manifest gave identical bytes. Removing #241's issue number, evidence and review in memory reproduced the prior data. The local fixture adds zero upstream operations and zero publication comparisons. The manifest retains 10,202 paths, 69 groups, six pending decisions and 1,910 operations. The historical audit retains 359 operations, 37 scenarios, 66 comparison files and 95 proposals. Remediation adds 1,551 operations and 145 comparison files.

### Initial support visibility

On source-built Portal, one desktop visit to newsletter help with disabled email failed **Initial support visibility**. The [check](../../packages/parity/test/newsletter-help.test.ts#L293-L306) could not confirm that the whole link was in the viewport. It returns false if the bounding box is missing or extends outside the viewport. The other 31 visits in the delivery and help run passed. With the same client, `pnpm parity test/newsletter-help.test.ts -t "Single newsletter help / disabled-1280" --reporter=verbose` passed unchanged, followed by all eight visits in the file. The direct screenshots from those two attempts were byte-identical. The [capture](../../packages/parity/test/newsletter-help.test.ts#L106-L120) follows the measurement and disables animations. It cannot establish the box position at the time of the assertion. The cause remains open.

## Next comparison

Keep [expired direct sign-in](G16a-source-welcome.md#expired-direct-sign-in) separate from the [Account Home expiry results](G16a-code-expiry.md#results). After #10, #31, #212, #215, #228, #240 and #241, compare the first use of a retained, unused expired code from `/#/portal/signin`. Check the warning, dismissal, retry with a fresh message, return and both sessions at desktop and phone widths. Leave #45 open.

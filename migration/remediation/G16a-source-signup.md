# The first free signup return on Source

[Phase 8.5 · #245](https://github.com/lukonik/ghostflare/issues/245) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 26 · Requires #10, #31, #210, #211, #240, #241 and #244.

[Batch 199](https://github.com/lukonik/ghostflare/blob/cd04b4b2d36847f03b7dbd8586ae1c48714d71bc/migration/sessions/phase-8.5.md#resume) assigned the [first signup return](G16a-named-welcome.md#first-signup-return). On a fresh publication with open signup, a new reader requests the free signup link from the homepage. The owner has an independent staff session. Neither context starts with a signed-in member.

## What the reader sees

**You've successfully subscribed to** is followed by the publication title. The browser stays on the Source homepage. The notice has a check mark, Close and no link. There is no Portal popup. Close and automatic dismissal both remove the result flags. Account remains available after reload, under Menu on the phone.

| Publication title saved through Admin | Result in both Ghost clients |
| --- | --- |
| `Tide & "Notes" < 8` | The title appears once in bold at weight 600. The ampersand, quotes and less-than sign are literal. |
| `Tide <b>&" Notes` | The unmatched opening tag makes Portal display `<strong>Tide <b>&" Notes</strong>` as plain text. The message has no descendant elements. |

The initial probe expected a bold title on every visit. It timed out on both Ghost clients at both widths with the unmatched tag. Reading the entire paragraph revealed the literal fallback. The [Portal translation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/notification.jsx#L69-L81) inserts the title before the interpolator processes emphasis. Its local dependency `@doist/react-interpolate` returns the whole string when the parser cannot pair the tags.

## Reproduce

1. Verify the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md). Use Ghost 6.85.0 with SQLite, Source 1.7.7, packaged Portal 2.72.0 and a separate Portal build from the pin. Run one client at a time on ports 3039 and 3040. Keep mail, links, cookies, codes, signed responses, credentials, logs and images private.
2. Run the [signup visits](../../packages/parity/README.md#check-the-first-signup-return-on-source) in changed and restored modes, then repeat on the local Worker. The [test](../../packages/parity/test/source-signup.test.ts) uses the same [request and exchange helpers](../../packages/parity/member-helpers.ts#L20-L86) for all three clients. Pair screenshots by title, width, dismissal and step.
3. For the original failure, export [cd04b4b](https://github.com/lukonik/ghostflare/commit/cd04b4b2d36847f03b7dbd8586ae1c48714d71bc) to a disposable directory. Add just the signup test and [shared notice checks](../../packages/parity/source-notice.ts). Install with the frozen lockfile and build. Set `PARITY_WORKER=1` and run `pnpm parity test/source-signup.test.ts --reporter=verbose`. To reproduce the shrinking button, use a separate disposable copy of the current revision with the signup handler. Remove only `flex-shrink: 0` from the direct notice button, rebuild and repeat the comparison with `-t close-1280`.
4. Repeat the [named and unnamed welcomes](G16a-named-welcome.md#reproduce), both [expiry paths](G16a-source-expiry.md#reproduce), [help and delivery checks](G16a-support-visibility.md#reproduce), [local mailbox](G16a-mailbox.md#reproduce-the-comparisons), [adjacent groups and inventory](G16a-single-retry.md#reproduce) and [offline preview](G05f-read-more.md#worker-preview-startup).

## Implementation

Ghost's [member middleware](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/middleware.js#L471-L551) exchanges the link before choosing the destination. The [upstream signup test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members/signin.test.js#L114-L148) exercises a configured welcome page. This publication uses the default return. The existing [Worker exchange](../../apps/worker/src/members/index.ts#L430-L481) already issued the session and returned the correct flags. All eight original Worker visits failed waiting for the notice.

[Source](../../apps/worker/src/source/source.js) now recognizes a successful signup on the root path without a fragment when the authenticated Account link is present. It reads the publication name from the escaped [navigation text](../../apps/worker/src/source/default.liquid#L35) and appends text nodes. An unmatched tag produces the literal fallback. The title cannot create elements. The result parameters do not supply a title or create a session.

Signup shares the direct sign-in entrance, Close, timer and history replacement. The expired sign-in retry remains specific to sign-in. Portal [sets a three-second display interval](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/notifications.ts#L45-L64) and [refreshes the profile on dismissal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/notification.jsx#L277-L306). The [cleanup tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/unit/notifications.test.ts#L75-L100) cover history replacement. The Worker uses the member navigation already rendered on Source.

On the first corrected desktop build, the two Close targets shrank to 27.0625 and 20.359375 pixels wide. The [Portal icon](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/notification.styles.ts#L97-L105) has a minimum width and padding. The [Worker button](../../apps/worker/src/members/email-notice.css) now keeps its full width when the message wraps. Both titles passed on both widths after that correction.

## Results

| Step | Packaged Ghost, source-built Portal and the corrected Worker |
| --- | --- |
| Request signup | Guest navigation offered Sign in and Subscribe. The integrity request returned 200 and sending the link returned 201. Both identity endpoints still returned 204. The owner found no subscriber before exchange. |
| Follow the captured link once | The browser received a 302 and a 200 homepage with only `action=signup` and `success=true`. The two member cookies were HTTP-only and scoped to the root. Account replaced the guest links. |
| Read the notice | Both title cases matched the results above. The notice was 74 pixels high, inset 12 pixels from the top and right. It measured 380 pixels across on desktop and 366 on the phone. The 32-pixel square Close target sat 10 pixels from the top and right edges. |
| Close or wait | Close hid the notice within a second of the click. The unattended path took at least 2.4 seconds. Both cleared the flags without adding to browser history or requesting the homepage again. |
| Reload | The clean homepage showed neither notice nor popup. Account, the signed identity and the Admin record persisted. |
| Read as a separate guest | Raw reads of the return URL and two clean homepage reads contained no reader email, UUID or Admin member ID. The guest document at the clean address contained none of these values. Both identity endpoints returned 204. Sign in and Subscribe were available. |

The reader kept a single free profile with no name, no paid subscriptions, the default newsletter, comment notifications on, announcements unset and delivery unsuppressed. The member projection reported `subscribed: false` while the Admin record reported `true` with the same newsletter. The reader received 403 on the staff profile lookup. The owner retained staff access and no member session. Both inboxes stayed unchanged through dismissal, reload and the guest check.

The comparison counts one reader POST for the link and one GET to exchange it. The two Ghost clients read the profile as a guest (204), on return (200), after dismissal (200) and on reload (200). The Worker browser made no profile requests. Independent API reads verified identity and default preferences on all three. The Worker landing was private and non-storable. It bypassed the cache and the repeated anonymous homepage read hit the cache.

All three clients passed eight visits each. Each caught the same 220 changed observations, 28 per ordinary visit and 27 per unmatched tag visit. The controls alter the observed redirect, message, child count, geometry, dismissal, history, saved data, inboxes, requests and guest exposure. The ordinary case also replaces the publication title.

## Review and limits

Independent code review confirmed the Close target shrinkage and verified that the [shared checks](../../packages/parity/source-notice.ts) retain the sign-in assertions. The reviewer identified missing browser profile counts. Added those checks and repeated the packaged visits. Type checking caught a nullable viewport inside the new helper and lint found an unused import. Both were corrected. Final review confirmed the profile checks and clarified which build reproduces the button failure.

Independent visual review covered 24 triplets and inspected all 20 distinct images. The Ghost clients matched byte for byte in every set. Both title formats matched the Worker in wrapping, position, check mark and Close icon. The browser measured the hit targets. Static images cannot establish keyboard focus or spoken output.

The [desktop Account hover difference](G16a-named-welcome.md#desktop-account-hover) remained visible after Close. The colors matched after automatic dismissal and reload. The Worker footer sat about a pixel lower. Across all eight phone menu comparisons after dismissal and reload, Home and About sat about four pixels lower on the Worker. Account had smaller text and a shorter button. At x = 40, the pink area spanned y = 774–818 on both Ghost clients and 777–819 on the Worker. These navigation differences remain open.

Keep balanced and self-closing tags separate. Source always treats the title as text. Portal's interpolator can create elements for complete tags. The guest check reads the flagged response as HTML and runs JavaScript on the clean homepage only. Portal's signup branch does not check for a member, while Source requires Account. Guest rendering of copied flags needs its own comparison. Neither a copied result URL nor the notification is evidence of identity.

Keep the [Account Home label decision](G16a-email-name.md#account-home-label), signup forms and input variants, existing subscribers, welcome pages, recommendations, paid signup, repeated links, concurrent changes and actual mail separate. No new exception, deployment, tag or release. Leave #45 open.

## Verification

Packaged Ghost and the Worker passed 153 shared cases in 43 files, plus ten Worker-only cases. All 92 source-built Portal cases in 14 files passed on both other clients. Counts use the file and test name once per client. They exclude diagnostics, changed runs, retries, isolated fixtures and filtered cases. The newsletter audience and delivery groups include only their selected scenarios.

The named and unnamed welcomes, previous Source upgrade, direct expiry, Account Home, disabled-membership navigation, both help paths, HTTP 500 and network rejection after delivery restoration, all four Worker reader changes, account switching, address reassignment and staff access passed. All three clients detected 240 changed sign-in observations and 426 altered help observations. The earlier phone expiry, newsletter progress, signup and confirmation failures did not recur. The comparisons retain separate expectations for [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision).

The pin, reference startup, smoke check and shutdown, frozen installs, builds, type checking, lint, formatting, 13 local fixtures, 25 content observations, 196 database tests and 174 Worker tests passed. The initial [offline preview warm-up](G05f-read-more.md#worker-preview-startup) timed out at 20 seconds during concurrent comparisons. The retry reused the compile cache and disabled pnpm's repeated dependency verification after the frozen install. It took 4.632 seconds. The default timeout passed both alone (3.459 seconds) and in the serial suite (4.373 seconds). The homepage returned 200 and unconfigured Admin setup returned 503. The cause of the first timeout remains unconfirmed.

All 400 migration tests passed. Independent inventory review confirmed four Portal operations, one Ghost operation and one new comparison file. Removing the new records in memory recovered the previous manifest exactly. Two regenerations preserved identical bytes, 10,202 paths, 69 groups, six pending decisions and 1,926 operations. The historical audit retains 359 operations, 37 scenarios, 66 comparison files and 95 proposals. Remediation adds 1,567 operations and 147 comparison files.

## Owner mail

The local inboxes distinguish the reader's action link from the owner's other messages. Both Ghost clients recorded one message to the owner before the signup request and one more after the exchange. Neither contained a member action link recognized by the fixture. The Worker recorded neither owner message. The reader received exactly one signup link on each publication.

Ghost [subscribes to free member creation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/staff/staff-service.js#L181-L191) and [selects staff recipients](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/staff/staff-service-emails.js#L32-L75). The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/services/staff/notifications.test.ts#L345-L380) exercise the alert. This comparison establishes recipients, timing relative to signup and member actions only. Keep setup mail, staff preferences, message contents, notification delivery and retries open separately. No exception was approved.

## Expired first signup link

The [direct expiry comparison](G16a-source-expiry.md) starts with an existing subscriber and an expired sign-in code. A new reader following an expired signup link has no previous account. Portal has a [signup error and retry link](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/notification.jsx#L99-L110). The [Worker exchange](../../apps/worker/src/members/index.ts#L430-L481) has separate expiry paths for an email change and a sign-in code. These are source findings.

Under [G16a](../audit/follow-ups.md#g16--account-and-subscription-screens), after #10, #31, #210, #211, #227, #240, #241, #242 and #245, compare the first use of an unused free signup link after advancing the [isolated publication clock](G16a-email-expiry.md) by 25 hours. Establish the actual redirect and notice on both Ghost clients first. At both widths check Close and the offered recovery path separately, the remaining address, reload, lack of a session or new record on refusal, fresh signup, independent owner and both inboxes. Retain the ordinary first use as a control. Keep exact boundary timing, earlier cleanup, replay, custom destinations, existing accounts, billing and actual mail separate.

# A named welcome after direct sign-in

[Phase 8.5 · #244](https://github.com/lukonik/ghostflare/issues/244) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 26 · Requires #10, #31, #215, #218, #240, #241, #242 and #243.

[Batch 198](https://github.com/lukonik/ghostflare/blob/9837637aa5f2fe04a04cafedf62f759db10e99bd/migration/sessions/phase-8.5.md#resume) assigned the [first-name comparison](G16a-support-visibility.md#named-greetings). The [original visits](G16a-source-welcome.md) covered a reader with no name. Use the same free subscriber, Sunday digest alone, enabled comment notifications, separate owner and two local inboxes. On half the visits the subscriber saves a multi-word name before signing out.

## Expected behavior

Ghost’s [profile formatter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/utils.js#L28-L38) splits the saved name at a space. Portal [reads the signed-in profile](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L334-L344) and [renders the first name as text](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/notification.jsx#L49-L60) when present. The [notification parser](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/notifications.ts#L45-L63) gives a successful sign-in three seconds before exit. The [upstream cleanup tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/unit/notifications.test.ts#L75-L100) cover removal of result parameters.

| Saved name | Profile first name | Welcome title |
| --- | --- | --- |
| Absent | `null` | `Welcome back!` |
| `Niala<b>&" Keelwood` | `Niala<b>&"` | `Welcome back, Niala<b>&"!` |

The synthetic first name contains a tag, an ampersand and a quote. The title must have no child element. A nested bold tag, a missing character, a displayed HTML entity or the surname would fail the comparison.

## Reproduce

1. Verify the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md). Follow the [direct welcome instructions](../../packages/parity/README.md#check-the-welcome-after-direct-sign-in) on packaged Portal and source-built Portal 2.72.0 with Ghost 6.85.0 and Source 1.7.7, then the local Worker. Run one client at a time on these ports. Keep captured mail, codes, links, credentials, signed responses, logs and screenshots local.
2. Run the [comparison](../../packages/parity/test/source-welcome.test.ts) in changed and normal modes. Match desktop and phone by saved name and dismissal path. The [shared setup](../../packages/parity/direct-signin.ts) reads back both name fields from the signed-in profile and the full name from Admin. The owner remains signed out as a member. Check the same reader again after the guest.
3. For the original behavior, build a disposable export of `9837637` with the frozen lockfile. Copy in only the revised comparison and shared setup. With `PARITY_WORKER=1` run `pnpm parity test/source-welcome.test.ts -t named- --reporter=verbose`. Restore the current build before comparing all eight visits.
4. Run `pnpm --filter @ghostflare/worker exec vitest run test/source-signup-access.test.ts`. Repeat the [support controls and adjacent groups](G16a-support-visibility.md#reproduce), the [expiry visits](G16a-source-expiry.md#reproduce), [mailbox](G16a-mailbox.md#reproduce-the-comparisons), [inventory and content checks](G16a-single-retry.md#reproduce) and [serial preview checks](G05f-read-more.md#worker-preview-startup).

## Implementation

The [Worker profile](../../apps/worker/src/members/preferences.ts) and [public route](../../apps/worker/src/posts/public.ts) share the first-name rule. The route uses the authenticated member’s name only on the root path with the successful sign-in flags. The URL supplies no name. [Liquid](../../apps/worker/src/source/default.liquid) escapes the first name on the member’s Account link. [Source](../../apps/worker/src/source/source.js) uses `textContent` and still requires a direct return with no fragment. The browser keeps the [original profile read counts](G16a-source-welcome.md#implementation-and-limits). The Worker needs no additional request for this greeting.

The [cache](../../apps/worker/src/posts/cache.ts) bypasses cookie-bearing requests and unrecognized query keys. The Worker comparison checks for a private, non-storable response, no surname in the landing HTML and neither name marker in the reloaded document. A separate guest reads the return URL and the clean homepage twice, then opens Source. The second anonymous homepage read must hit the Worker cache. Neither name marker may appear in the guest HTML or document.

The [reviewed Source set](../../apps/worker/src/source/index.ts) changed because the Account link changed. [Template tests](../../apps/worker/test/source-signup-access.test.ts) cover the complete previous package from `73a92cc`, a modified layout and the earlier upgrades. They also cover escaping, a guest, a preview, page two, disabled memberships and an empty name. An initial test caught an empty attribute because Liquid treats an empty string as true. The renderer now omits it.

## Results

On the original Worker the four named returns showed **Welcome back!**. Only the full message and first-name assertions failed. The stored name, session and private response checks already passed.

Both Ghost clients and the rebuilt Worker passed all eight visits each. They matched the titles above and the second line “You've successfully signed in.” Each client caught the same 240 altered observations, 27 per unnamed visit and 33 per named visit. The altered values included a full name instead of the title, a child element and simulated guest exposure.

| Step | Result on all three clients |
| --- | --- |
| Request a code at `/#/portal/signin` after sign-out | The reader had no active profile or session. One local sign-in message followed the signup message. |
| Enter the code once | The browser verified it and followed a 302 to the homepage with only `action=signin` and `success=true`. No form remained. The title contained literal text and no descendant element. |
| Inspect the notice | The 74-pixel-high notice sat 12 pixels from the top and right. Its width was 380 pixels on desktop and 366 on the phone. It had one 32-pixel square close target and no link. |
| Close or wait on separate visits | Close hid the notice within one second of the click. Automatic dismissal took at least 2.4 seconds. Both cleared the flags without another homepage request or increasing history length. |
| Reload | No notice or popup appeared. Account remained reachable, under Menu on the phone. The same signed identity and profile persisted. |
| Read as a guest after the named visit | Both identity endpoints returned 204. Sign in and Subscribe were available. Neither name marker appeared on the guest reads. The Worker recorded a member bypass and a guest cache hit. |

The reader kept the same email, UUID, free status, Sunday digest alone and comment notifications. The owner’s directory retained the subscriber ID and saved name. The reader still received 403 on the staff lookup. The owner kept independent staff access. Both inboxes stayed unchanged after the single sign-in request. The only observed reader writes after setup were the send and verification requests.

## Review and limits

Independent review verified that the authenticated session and the profile use the same stored name. The reviewer also recomputed the previous template digest at both `73a92cc` and `9837637`. Review identified an unchecked profile field. The comparison now checks `firstname` separately from `name` and the visible title. The packaged visits passed again with this check. Source-built Portal and the Worker also passed it.

Independent visual review covered 24 sets of three captures and inspected all 14 distinct images. The two Ghost clients matched byte for byte in every set. The first name, weight, notice placement and centered cross aligned. The earlier [menu and footer differences](G16a-source-welcome.md#review) remain. The Worker’s phone links sit about four pixels lower, with a smaller Account label and a slightly lower, shorter button. The desktop footer is about a pixel lower.

### Desktop Account hover

The [earlier color difference](G16a-source-welcome.md#review) is visible after Close. On a separate repeat of both named desktop visits, the pointer rested on Account after the click. Both Ghost clients reported opacity 0.95 and the Worker reported 0.8. Their computed background was the same RGB value (255, 26, 117). Automatic dismissal left Account unhovered at opacity 1 on all three clients.

To reproduce, in a disposable copy of the comparison after the dismissed capture, read `matches(":hover")`, computed opacity and background on the navigation Account link. Move the pointer to (1, 600), wait a frame and finish the link’s animations before capturing again. All three clients returned to opacity 1. Within each client the new capture matched automatic dismissal byte for byte. Keep this navigation difference open separately.

Keep the [Account Home label decision](G16a-email-name.md#account-home-label), other naming cases, other notices, concurrent changes, replay, billing and actual delivery separate. Static images establish neither keyboard focus nor spoken feedback. No exception was approved. Leave #45 open.

## Verification

Matching by file and test name gave 145 shared passes in 42 files on packaged Ghost and the Worker, plus ten Worker cases. All 84 cases in 13 files on source-built Portal passed on both other clients. These totals exclude altered runs, the original build, isolated fixtures, filtered cases and the pointer diagnostic. Only the two selected audience and delivery comparisons ran from the larger newsletter groups.

All three clients caught the same 426 [help alterations](G16a-support-visibility.md#comparison-and-controls). The mailbox and support fixtures passed all 13 tests. The adjacent visits included direct expiry, Account Home, raw navigation under disabled memberships, HTTP 500 and connection reset after delivery restoration, four Worker reader changes, account switching, address reassignment and staff access. The previously observed mobile expiry timeout, newsletter timing failure, unsuccessful signup and unsuccessful confirmations did not recur. The comparisons retain separate expectations for [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision).

The reference pin, startup, smoke check and shutdown passed. Frozen installs and builds passed in the workspace and for both local client builds. Warnings concerned large chunks, upstream workspace settings, the i18next-parser engine range and Vite configuration loading. Type checking, lint, formatting, 25 content observations, 196 database tests and 174 Worker tests passed. With the [offline setup](G05f-read-more.md#worker-preview-startup) the unconfigured preview passed at the default timeout in 2.142 seconds alone and 3.057 seconds in the serial suite.

All 398 migration checks passed. Independent inventory review verified two Portal operations and one Ghost operation. Removing #244 in memory recovered the prior manifest exactly. Two generations retained identical bytes, 10,202 paths, 69 groups, six pending decisions and 1,921 operations. The historical audit retains 359 operations, 37 scenarios, 66 comparison files and 95 proposals. Remediation adds 1,562 operations and 146 comparison files. The welcome visits extend the file already assigned to #240.

## First signup return

The [member comparison](../../packages/parity/test/member.test.ts#L15-L24) verifies the signup link and identity, then signs out. The [Portal comparison](../../packages/parity/test/member-portal.test.ts#L112-L122) continues to Account. Neither checks the notice on the first free signup return to Source. [Ghost’s notification](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/notification.jsx#L69-L81) has a separate signup branch with a publication title. [Worker Source](../../apps/worker/src/source/source.js) currently handles sign-in and email change. This is a source finding.

Under [G16a](../audit/follow-ups.md#g16--account-and-subscription-screens), after #10, #31, #210, #211, #240, #241 and #244, compare the first use of a captured free signup link requested from the homepage under open signup. Start with the [existing request and link helpers](../../packages/parity/member-helpers.ts#L20-L86), a new reader and a separate owner. Establish both Ghost clients’ actual destination and result before checking the Worker. At both widths compare the publication title as text, greeting, Close and timed dismissal on separate visits, URL cleanup, reload, signed identity, default preferences, Admin record, guest isolation and both inboxes. Keep custom redirects, signup input variants, existing subscribers, paid plans, replay and actual mail separate.

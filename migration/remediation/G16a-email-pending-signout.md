# Signing out before confirming a new address

[Phase 8.5 · #222](https://github.com/lukonik/ghostflare/issues/222) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 23 · Requires #10, #31 and #212–221.

**Signing out leaves the verification link usable.** Following it in the same browser signs the reader in at the new address. The account, newsletter and comment preferences survive. The existing Worker matched Ghost on this sequence. Only the comparisons and evidence changed.

[Batch 176](https://github.com/lukonik/ghostflare/blob/e8506b6899120fb4b5d60998513a675d55876e3e/migration/sessions/phase-8.5.md#resume) assigned the [reverse of the earlier sign-out comparison](G16a-email-unsubscribe.md#signing-out-before-confirmation). Each [browser visit](../../packages/parity/test/email-pending-signout.test.ts) starts with an independent owner and an unnamed free subscriber. Only Sunday digest is selected and Comments is on. A return to the default newsletter would be visible. Automations are off and both inboxes are local.

## What the reader and owner see

The reference runs use Ghost 6.85.0 with SQLite, Source 1.7.7 and Portal 2.72.0, first the packaged client and then the build of the pinned source. Each client runs the same two paths at 1280 × 800 and 390 × 844.

| Step | Expected from Ghost and observed on the local Worker with D1 |
| --- | --- |
| Request an unused address in Account Home → Edit | The empty profile PUT and identity GET return 200. The email POST returns 201. “Check your inbox to verify email update” appears. The original address remains active. |
| Wait for the notice to disappear | Both visits still show the original address. The control stays signed in and sends no DELETE. |
| On the other visit choose Sign out | One DELETE to `/members/api/session/` sends `{"all":false}` as JSON. A 204 is followed by navigation to the publication root without a query or fragment. |
| Check the desktop header or open the phone menu | The reader sees Sign in and Subscribe. The member profile and identity each return 204. Admin still lists the same member at the original address only. |
| Open the original link in the same browser on either path | A 302 leads directly to the publication root with `action=updateEmail` and `success=true`. The verification link stays out of the destination. “Success! Your email is updated.” appears and disappears. |
| Reopen Account Home, Edit and Manage | The same subscriber is signed in at the new address with a blank name. The default newsletter is off. Sunday digest and Comments are on. |

The [shared checks](../../packages/parity/pending-email.ts) compare the signed reader identity and profile with the Admin listing while signed in. The owner sees one free member at the active address and none at the other. Both the member UUID and Admin ID stay fixed. The reader receives 403 for the staff lookup. The owner retains the original staff identity and has no reader session. The original inbox receives only signup and the new inbox receives only email verification. Neither path needs a fresh sign-in message.

## How the two actions interact

Portal’s [Sign out button](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/components/account-footer.tsx#L13-L25) calls the [Account Home handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/account-home-page.tsx#L30-L34). The [upstream test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/unit/components/pages/AccountHomePage/account-home-page.test.tsx#L28-L33) checks dispatch. The [action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L128-L146) uses the [ordinary DELETE](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L574-L593). The [route](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/members/app.js#L79-L83) and [handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/middleware.js#L379-L393) end that session. Ghost [clears the browser cookie](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-ssr.js#L291-L300).

On the later navigation Ghost [looks up the original address and updates the member by ID](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/members-api.js#L321-L334). It [sets a session cookie](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-ssr.js#L230-L277) and [redirects to the publication](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/middleware.js#L467-L549). [Portal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/notification.jsx#L95-L98) supplies the success notice.

The Worker’s [account footer](../../apps/worker/src/members/account.tsx) calls [logout](../../apps/worker/src/members/portal.tsx). The [member handler](../../apps/worker/src/members/index.ts) checks the displayed member UUID before removing the current session. The [D1 confirmation](../../packages/database/src/members.ts) separately checks the original UUID, address, member version and availability of the destination. [Better Auth](../../apps/worker/src/members/session.ts) checks the confirmed address against the same UUID before creating the session. [Source](../../apps/worker/src/source/source.js) supplies the notice.

## Reproduce

Run the [reference checks](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [two sign-out paths](../../packages/parity/README.md#sign-out-before-confirming-a-new-email). The [earlier comparison](../../packages/parity/test/email-signout.test.ts) now shares the [sign-out and guest navigation helpers](../../packages/parity/portal-email.ts). Run its nine cases on both sites along with the [adjacent groups](G16a-email-signout.md#reproduce). For the packaged client, pinned client and Worker settings in the new comparison also run the following from the repository root.

```powershell
pnpm parity test/email-name.test.ts test/email-newsletter.test.ts test/email-comments.test.ts test/email-unsubscribe.test.ts --reporter=verbose
```

Use the [serial Worker checks](G05f-read-more.md#worker-preview-startup) and [database, content and migration checks](G15d-comment-sorting.md#reproduce).

## Verification and limits

Each client detected 78 deliberate differences. Each control caught 17. Signing out added five per width for the request body, destination, guest navigation, active address in Admin and mail. Changed mode alters observations in memory. The actual request always used ordinary sign-out.

Across 25 files Ghost and the Worker each passed the same 80 cases, including #10, #31, #105, #108 and #208–222. The Worker passed the five additional cases skipped on Ghost. The pinned client also passed the 16 adjacent visits for name, newsletter, Comments and combined opt-out changes. We matched cases by name and counted each once. The observations on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision) still need maintainer decisions.

The first packaged-client run in changed mode and the first typecheck exposed a missing import in the shared helper. A retry overlapped the pinned run on port 2996. We excluded both attempts, fixed the import and repeated the comparison with the port free. An early PowerShell invocation split the separate sign-out filename into characters and selected unrelated tests. We stopped it, removed its disposable Compose project and passed the filename as one argument.

**One additional Ghost confirmation failed.** The first normal packaged run passed all four visits. During a repeat, `signed-out-1280` reached the guest state with the expected listing and mail. The original link then returned `success=false` at [followLink](../../packages/parity/member-helpers.ts#L72), before the redirect comparison. The other three visits passed. With the packaged client, `pnpm parity test/email-pending-signout.test.ts -t signed-out-1280 --reporter=verbose` passed, followed by all four cases in the unchanged file. The pinned client and Worker each passed all four. The failure cause remains unknown.

Independent code review found no blocking issue. The shared sign-out checks preserve the session request, account switch guard, guest navigation, owner isolation and mail checks. The reviewer flagged a separate possible issue in the [local mailbox](../../packages/parity/staff-mail.ts#L245-L255), which applies quoted-printable substitutions even after base64 decoding. The failed run did not establish a decoding error. Keep the mailbox observation open. Neither the mailbox nor the success assertion changed.

Reference pin, startup, smoke and shutdown passed. Frozen installs and builds passed for the workspace, Portal and Comments UI. Warnings included chunk sizes and upstream tool settings. Typecheck, lint, formatting, 195 database tests, 25 content comparisons and 162 serial Worker tests passed, including all 28 [member email tests](../../apps/worker/test/member-email.test.ts). The unconfigured preview exceeded 20 seconds on the initial diagnostic run. At the default five-second timeout it passed in 3.56 seconds alone and 3.16 seconds in the suite. The homepage returned 200 and unconfigured Admin setup returned 503.

Independent inventory review verified nine operations on nine pinned paths and six target files. Six operations are ports and three are replacements. Removing #222 in memory reproduced the entire previous [manifest](../manifest.json), including 1,757 earlier operations. Regeneration retained 10,202 paths in 69 groups with six decisions pending. All 368 migration checks passed, including the [two assignment checks](../audit/remediation.test.mjs). The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,407 operations and 139 comparison files.

## Visual review

Independent review compared all 26 sets of three captures. The notices, guest actions, displayed addresses and saved choices agreed. Match the step, path and width in `packages/parity/test-results/email-pending-signout/`.

- In `ready-signed-out-1280`, both Ghost clients overlay the blurred publication with the pink Account button at upper right. The Worker shows a gray backdrop with a small Account control at upper left. Both visits started at the same Account Home fragment. [Worker Source](../../apps/worker/src/source/source.js#L3-L30) opens a [separate Portal document](../../apps/worker/src/worker.ts#L113) with its [own Account control](../../apps/worker/src/members/portal.tsx#L469-L476).
- In `guest-signed-out-390`, the Worker phone menu sits about six pixels lower. In `confirmed-signed-out-390`, the avatar, close icon, spacing and Emails row shading differ. In `reopened-signed-out-390`, the Worker fields sit higher and the placeholder is darker. The notice close icons also differ.
- In `choices-signed-out-390`, the Worker shades the Comments row. The pinned client places that switch lower than the packaged client. Keyboard order, spoken output and precise transition timing were outside this comparison.

## Free member entitlements

The [G16a proposal](../audit/follow-ups.md#g16--account-and-subscription-screens) also asks for entitlement responses. The [pinned route](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/members/app.js#L80-L84) uses a [separate handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/middleware.js#L330-L339). The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-frontend/members.test.js#L117-L134) expect 204 for a guest and 200 for a signed-in member. Ghost [derives the active tiers](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/members-api.js#L438-L460) and [issues a read-only response](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/services/token-service.js#L41-L64). The [Worker member router](../../apps/worker/src/members/index.ts) has no explicit entitlement handler at this revision. This is a source observation. The current comparison reads identity and profile only.

Continue G16a after #10, #31 and #212–222. Using the same local owner and free subscriber, compare `GET /members/api/entitlements` before requesting a new address, while confirmation is pending, after ordinary sign-out and after confirming in the same browser. Keep the signed-in control. Check status, media type, guest body, signed-in address, UUID, read-only scope, lifetime, paid flag and active tier list against the reference. Verify the signed response using the publication’s public keys. Keep the response and all credentials private. Preserve the separate identity and staff checks. Leave paid tiers, other browsers, all-device sign-out, expiry, concurrent changes, suppression and delivery separate. Leave [#45](../sessions/phase-9.md) open.

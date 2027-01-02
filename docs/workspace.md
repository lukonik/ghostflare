# Ghostflare workspace

Use Node.js 24 or 26 and pnpm 11.25.0. Install the pinned pnpm version with `npm install -g pnpm@11.25.0` if needed. Run the commands below from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
```

`pnpm build` creates the Worker and its static assets in `apps/worker/dist`. `pnpm test` runs the [local D1 tests](../packages/database/README.md), builds the Worker and runs the Worker tests. The preview check verifies that an unconfigured Worker serves the smoke page and returns 503 for Admin setup. Run that check in a clean checkout without `apps/worker/.dev.vars` or other development settings. Vite can copy them into the preview build. Keep that output private.

## Start an isolated publication

Use the [first setup comparison](../migration/remediation/G13a-setup-accent.md) to check which settings survive a restart. The local Worker keeps the title and description but omits the saved and public accent color. Use a fresh fixture for each case and keep the inbox on loopback.

This local rehearsal needs Node.js and pnpm. It runs the built Worker on loopback without Ghost, Docker or a Cloudflare account. Use synthetic data. Leave mail, billing and webhook destinations unset.

From the repository root in PowerShell or Bash, run `pnpm install --frozen-lockfile` and `pnpm build`. Choose an unused name and port. The commands below use `harbor` and `8787`. Start with a new `apps/worker/.wrangler/harbor` directory. Wrangler creates it on first use.

```sh
node -e "require('node:fs').writeFileSync('apps/worker/.env.harbor','ADMIN_ORIGIN=http://127.0.0.1:8787\nBETTER_AUTH_SECRET='+require('node:crypto').randomBytes(32).toString('hex')+'\n',{flag:'wx',mode:0o600})"
pnpm --filter @ghostflare/worker exec wrangler d1 migrations apply DB --local --config dist/server/wrangler.json --persist-to .wrangler/harbor
pnpm --filter @ghostflare/worker exec wrangler dev --local --config dist/server/wrangler.json --persist-to .wrangler/harbor --env-file "$PWD/apps/worker/.env.harbor" --ip 127.0.0.1 --port 8787
```

The first command writes a random secret once and refuses to overwrite an existing file. Keep the ignored environment file and state directory private. Use the absolute environment file path shown above. A 503 on `/ghost/api/admin/authentication/setup/` means the origin or secret is missing. Confirm the D1 migrations succeeded and Wrangler lists `DB`, `THEMES`, `MEDIA`, `IMAGES` and `NEWSLETTER_QUEUE` locally. The [configuration](../apps/worker/wrangler.jsonc) also declares a one-minute Cron Trigger. This walkthrough exercises web publishing only.

1. Open [Admin](http://127.0.0.1:8787/ghost/) and create a test owner. In **Posts**, write a post, choose **Publish**, continue to final review and confirm. Check the article in a fresh browser at [the publication](http://127.0.0.1:8787/).
2. Save a second post as a draft. Stop Wrangler with Ctrl+C. Repeat the migration and dev commands with the same paths and port. Reopen Admin in the original browser and verify that the draft and public article survived. A new device can require [mail verification](../packages/parity/README.md#compare-owner-sessions).
3. In another terminal, repeat all three commands with `harbor` replaced everywhere by `breakwater` and `8787` by `8788`. Use a separate browser profile for the second owner because loopback cookies can span ports. Expect a new setup form and an independent post list. Each Worker needs its own state directory, origin and secret. Changing the port alone leaves the storage shared.

The [automated rehearsal](../packages/parity/README.md#compare-independent-installations) runs both publications in Chrome and removes its disposable state. The local database ID and resource names are examples for Wrangler. Hosted isolation requires separate D1 databases, R2 buckets, queues and secrets for each publication. This procedure makes no remote changes.

## Develop locally

Use the [staff comparison](../packages/parity/README.md#compare-owner-sessions) for a fresh, fully configured Admin on every run. For manual testing, apply `pnpm --filter @ghostflare/worker exec wrangler d1 migrations apply DB --local` only on a disposable local publication. In the ignored `apps/worker/.dev.vars`, set `ADMIN_ORIGIN` to `http://127.0.0.1:3000` and `BETTER_AUTH_SECRET` to a fresh random 32-byte secret. Open `/ghost/` on that origin with `pnpm dev`. Use a fictitious owner. Returning on a new device requires a loopback mail sink configured as `STAFF_MAIL_URL`. The automated scenario supplies one. Admin fails closed without the origin and secret.

For [staff invitations and role changes](../packages/parity/README.md#compare-editorial-roles), use the disposable fixtures or apply the local migrations through `0006_staff_invites.sql` before signing in. As the owner, open **Staff** and choose **Invite people**. The same loopback mailbox receives invitation links. Keep those links private. Use a separate browser context for the invitee. The Admin API checks current roles on each request. Reopening an editor refreshes the available controls.

Apply [0007_publication_settings.sql](../packages/database/migrations/0007_publication_settings.sql) as well before using a configured publication with this build. The migration preserves the existing title. As Owner or Administrator, open **Settings** to change the title and description. Choose **Navigation → Customize** to edit primary and secondary links. Drag a handle or press Space, use the arrow keys and press Space again. Save, reload and check both the header and footer on Source. The [settings comparisons](../packages/parity/README.md#compare-publication-settings-and-navigation) use fresh local databases with all migrations applied.

Apply [0008_pages.sql](../packages/database/migrations/0008_pages.sql) before running this build against existing local data. Existing entries keep their post URLs. As Owner, open **Pages → New page**, add text and an image, save and reopen the draft. Use **Preview** before publishing. The published page has its own address and stays out of Posts, the home feed and `/rss/`. Reopen it from Pages to unpublish. **Unpublishing a page leaves saved preview links active.** Use a new draft for edits that must remain private. The [standalone page checks](../packages/parity/README.md#compare-standalone-pages) use disposable publications.

Apply [0009_tags.sql](../packages/database/migrations/0009_tags.sql) after the page migration. As Owner, create a tag in **Tags → New tag** or enter one in **Post settings → Tags**. Drag a tag or focus it and press Alt with an arrow key to reorder it. A public tag in the first position links to its archive on Source. Names starting with `#` create internal tags. Readers can query them with a Content API key, so keep sensitive information out of tag names. See the [tag comparisons](../packages/parity/README.md#compare-post-tags).

Apply [0010_authors.sql](../packages/database/migrations/0010_authors.sql) after tags. Each existing post and page needs a matching staff record for its first author. If a record is missing, restore it and retry the migration. In **Staff**, edit your profile and social links. As Owner, open **Post settings → Authors** and add a second writer. Drag a name or focus it and press Alt with an arrow key to change the order. Save, publish and follow each byline link to the writer’s archive. See the [author comparisons](../packages/parity/README.md#compare-authors-and-bylines).

To [check archive pagination](../packages/parity/README.md#compare-source-archives), publish more than 12 posts with a common public tag and author. Follow the tag or byline on an article and scroll to the footer. Source loads older cards without changing the address. To open just the second page, append `page/2/` to the archive URL. A standalone page can make its tag or author visible but never fills a card slot.

Apply [0011_scheduling.sql](../packages/database/migrations/0011_scheduling.sql) after authors, as one migration before running this version of the Worker. The migration rebuilds the post table and restores bylines, tags and pending email records. Use the local Wrangler migration command above on a disposable publication. Keep an Owner on the publication.

Open a draft and choose **Publish → Right now → Schedule for later**. Pick the publication date and time in UTC, continue to final review and confirm. A scheduled post or page stays private at its public address. **Copy link** shares the preview, so give it only to intended reviewers. Reopen the item to **Update** its content or choose **Unschedule** to return to draft. To change the date in Admin, unschedule and schedule again. The [one-minute Cron Trigger](../apps/worker/wrangler.jsonc) checks for all due items. Use the [controlled scheduling comparisons](../packages/parity/README.md#compare-scheduled-publication) to deliver local ticks.

Use the [rich card comparisons](../packages/parity/README.md#compare-rich-editor-cards) to reopen an Admin draft with a code block, divider, button and callout. Edit and save the cards, reopen the draft and publish it to inspect Source. Use the default card audience for this exercise. The Admin API accepts a top-level button for [free members](../migration/remediation/G03e-web-buttons.md), [paid members](../migration/remediation/G03e-paid-buttons.md), [all members or guests only](../migration/remediation/G03e-member-guest-buttons.md).

To [share a button with guests and one member group](../migration/remediation/G03e-shared-guest-buttons.md), set `visibility.web.nonMember` to `true` and `visibility.web.memberSegment` to `status:free` or `status:-free`. A signed-in reader sees only the buttons for their group. A complimentary subscription counts as paid. Include a separate `visibility.email.memberSegment` on each restricted button. For example, a button shared with guests and paid readers on the site can go to free subscribers by email. Other card types and restricted audiences can prevent saving. [G03](../migration/gaps.md#g03) lists the limits.

To [keep a button off the website](../migration/remediation/G03e-hidden-web-buttons.md), set `visibility.web.nonMember` to `false` and `visibility.web.memberSegment` to the empty string. Set `visibility.email.memberSegment` to `status:free` for free subscribers or `status:-free` for paid and complimentary subscribers. The Admin API keeps the button in Lexical and omits it from web HTML and text. Check the email preview for each audience before sending.

If a button is missing from the site, check the exact web segment. With both audience settings present, an [unrecognized web segment](../migration/remediation/G03e-unknown-web-buttons.md) such as `status:gold` hides the button even when `nonMember` is `true`. The saved setting stays editable and the newsletter still follows its own segment.

**Keep both audience objects when updating a button.** [Removing the email object](../migration/remediation/G03e-missing-button-email.md) can make a paid link public on Ghost 6.85.0 even when the saved web setting still says paid. The Worker rejects that edit with 422 and keeps the previous revision. On an already public button, omitting the email object without legacy flags includes the link in all three newsletter previews on both sites.

When editing an [older newsletter-only button](../migration/remediation/G03e-legacy-hidden-buttons.md) through the Admin API, keep its original `visibility` fields together. For example, `{"emailOnly":true,"segment":"status:free"}` reaches free subscribers. With `{"showOnWeb":false,"showOnEmail":true,"segment":"status:paid"}`, complimentary subscribers also qualify for the paid edition. A blank legacy `segment` with email enabled includes everyone. An empty current `email.memberSegment` excludes everyone.

Apply [0012_feature_images.sql](../packages/database/migrations/0012_feature_images.sql) in one batch after scheduling. The [Worker configuration](../apps/worker/wrangler.jsonc) uses the `MEDIA` R2 bucket for originals and variants and the `IMAGES` binding for transformations. The local [responsive image checks](../packages/parity/README.md#compare-responsive-images) need no Cloudflare account. Publish a wide PNG in a Koenig image card and open the article in fresh desktop and mobile browser contexts. Inspect the selected image under Network.

For a post or page cover, pass the local upload URL as `feature_image` and the description as `feature_image_alt` through the Admin API. Send `null` to clear each field. The editor does not yet have a cover picker. A cover is public metadata even for a members-only post. A known media URL, including the original with the `_o` suffix, remains public after withdrawal.

To try [file, audio and video cards](../packages/parity/README.md#compare-file-audio-and-video-cards), type `/file`, `/audio` or `/video` on a blank line. Select the card and choose a text file, playable WAV or MP4. Wait for the video thumbnail before saving. Reopen the draft and publish it, then download the file or play the recording in a fresh browser. If an audio file has no readable duration, the picker returns without a recording. If a video thumbnail fails, the editor offers a retry but the saved draft and preview can still contain the video. Check the preview, replace the file or delete the card before publishing. These uploads use the existing `MEDIA` bucket with no new migration. Keep the whole multipart request under 10 MiB. Anyone with the asset URL can retrieve it, including an unreadable upload or an earlier file you replaced. Restricting the post or removing a card leaves the uploaded file available.

For an unconfigured Worker, run `pnpm dev` and open `http://127.0.0.1:3000/`. The page should display **Ghostflare Worker is running**. To serve the production build locally, run `pnpm build` followed by `pnpm preview` and open `http://127.0.0.1:4173/`. Press Ctrl+C to stop either server.

The port's workspace discovers packages under `apps/` and `packages/`. The Ghost checkout under `upstream/ghost` uses its own toolchain. Building, checking, and serving the Worker requires no Ghost checkout, database, or Cloudflare account.

Vite regenerates `apps/worker/src/routeTree.gen.ts` when starting development or building. Commit route-tree changes when adding or changing file routes so a fresh checkout can type-check immediately. See the [TanStack Router FAQ](https://tanstack.com/router/latest/docs/faq#should-i-commit-my-routetreegents-file-into-git).

## Check a member account

Apply [0015_member_preferences.sql](../packages/database/migrations/0015_member_preferences.sql) after 0014 in one local D1 batch. Existing members keep their account and start with no newsletters because the earlier schema recorded no consent. New signups get the active defaults unless they choose a different set. The first newsletter takes the publication title at setup.

Use a [disposable publication and loopback mailbox](../packages/parity/README.md#compare-member-profiles-and-subscriptions). Open **Subscribe** on Source. With multiple newsletters, select the ones to receive and choose **Continue**. Follow the captured link, open **Account** and edit the name. **Emails → Manage** lists each newsletter and comment notifications. **Unsubscribe from all emails** leaves the reader signed in. After **Sign out**, use **Sign in** to verify the choices again.

To [check a direct sign-in](../packages/parity/README.md#check-the-welcome-after-direct-sign-in), sign out an unnamed free subscriber and open `/#/portal/signin` on Source. Request a code and enter it once from the local inbox. Close **Welcome back!** or let it disappear. The address should return to `/`. Reload to check that the notice stays gone and **Account** is still available. On a phone, open **Menu** to see it.

To [check expiry on that same route](../packages/parity/README.md#recover-from-an-expired-direct-sign-in), use the disposable member clock. After 25 hours the unused code returns the guest to Source with **Could not sign in. Login link expired.** Close leaves `?errorCode=TOKEN_EXPIRED` in the address. On a separate visit, choose **Click here to retry** and request a new code. Only the fresh code should restore Account and the saved newsletter choices.

In Admin, an Owner, Administrator or Super Editor can open **Members**, search by name or email and inspect the reader's active newsletters. These choices are read-only in Admin. An Owner or Administrator can create another newsletter through `POST /ghost/api/admin/newsletters/` with `{"newsletters":[{"name":"Sunday digest","subscribe_on_signup":false}]}`. Existing readers keep their current choices.

As a free subscriber, choose **Account → Edit**, enter an unused email and save. Before following the local verification link, edit just the name and save again. The new name should appear beside the original address. Follow the first link in the new inbox, then reopen **Account**. Check the [saved name and newsletter choices](../packages/parity/README.md#confirm-an-email-change-after-editing-a-name) under the new address.

On a separate visit, start with Sunday digest alone and request a new email address. Open **Emails → Manage** and turn on the publication newsletter without turning off the digest. Follow the original link in the new inbox. Reopen **Manage** and [check both switches](../packages/parity/README.md#confirm-an-email-change-after-adding-a-newsletter). Admin should show the same subscriber with both newsletters at the new address.

To [check comment notifications](../packages/parity/README.md#confirm-an-email-change-after-turning-off-comment-notifications), start again with Sunday digest alone and Comments on. Request a new address, then turn off **Comments** in **Emails → Manage**. Follow the original verification link. Reopen **Manage** and check that Comments is still off and Sunday digest is the only selected newsletter.

Repeat with a fresh subscriber and choose **Unsubscribe from all emails** while the new address awaits confirmation. All three switches should turn off, **Get help** should disappear and the unsubscribe button should become disabled. Follow the original link, reopen **Manage** and [check the saved choices](../packages/parity/README.md#confirm-an-email-change-after-unsubscribing-from-all-emails). Admin should show the same subscriber at the new address with no active newsletters.

The [disabled email comparison](../packages/parity/README.md#restore-email-delivery) uses a local subscriber with delivery turned off and Sunday digest still selected. Under **Emails → Manage**, choose **Re-enable emails** to clear the local delivery flag. The subscriber keeps their newsletter and comment preferences. With `BULK_MAIL_URL` configured, the Worker returns 503 and leaves the flag in place. Provider suppression removal remains open.

With one newsletter and comments off, subscribers can open [**Not receiving emails?**](../packages/parity/README.md#open-help-from-the-single-newsletter) below **Subscribed** on Account Home. The shortcut opens help even when delivery is working. **Back** returns to Account Home. Opening help leaves the newsletter switch and delivery status unchanged.

To link a signed-in subscriber [directly to newsletter help](../packages/parity/README.md#open-newsletter-help-directly), append `#/portal/account/newsletters/help` to the publication homepage. The page shows the subscriber's address, the sender to add to contacts and the support link. **Close popup** is the first control. There is no previous account screen, so the page omits **Back**.

For [an explanation of disabled email](../packages/parity/README.md#open-disabled-email-help-directly), use `#/portal/account/newsletters/disabled`. Subscribers can read about spam complaints and permanent bounces even while delivery is enabled. This page offers a support link and has no **Back**, **Close popup** or **Re-enable emails** button. Press Escape in the Worker or click outside the desktop dialog. On a phone the dialog fills the screen.

If delivery is disabled on that publication, choose **Emails → Manage**. **Back** keeps the warning. [**Re-enable emails**](../packages/parity/README.md#restore-delivery-with-one-newsletter) returns to Account Home with a confirmation. The warning and **Manage** disappear. The newsletter stays selected and the help shortcut remains available.

To [change the subscription while delivery is disabled](../packages/parity/README.md#change-the-sole-subscription-while-delivery-is-disabled), switch **Email newsletter** off on Account Home. Help disappears and the warning remains. Switching it on again restores help and leaves delivery disabled. If you choose **Re-enable emails** while unsubscribed, the confirmation says “You have been successfully resubscribed” but the newsletter stays off. Check the switch to see your saved choice.

If the publication [refuses the change](../packages/parity/README.md#retry-a-refused-newsletter-change), Account Home shows “Failed to update newsletter settings”. Close the notice or wait for it to disappear. The switch still shows the saved choice. Activate it again to retry.

If [**Re-enable emails** fails](../packages/parity/README.md#retry-a-refused-request-to-re-enable-emails), Account Home shows “Your email has failed to resubscribe, please try again”. The newsletter stays selected. Dismiss the error and open **Emails → Manage** again to retry.

If you see “You have been successfully resubscribed” but **Emails disabled** stays open, the [profile refresh may have failed](../packages/parity/README.md#reopen-after-a-failed-profile-refresh). Delivery is already enabled. **Back** can still show the old warning. Reload the account page to see the saved status without submitting again.

If the [connection drops during that refresh](../packages/parity/README.md#lose-the-connection-after-restoring-delivery), Portal returns to Account Home automatically. You may see the confirmation and the old warning together. Reload the account page once the connection returns to check the saved delivery status.

Keep magic links and signed unsubscribe URLs private. The latter authorize preference changes without signing in. For the delivery help screen, set `DEFAULT_EMAIL_ADDRESS` to the public sender address. It falls back to `noreply` at the publication hostname. This setting does not enable mail delivery. See [G16](../migration/gaps.md#g16) for the limits of the local setup.

## Set who can subscribe

Apply [migration 0029](../packages/database/migrations/0029_members_signup_access.sql) after 0028. Existing publications keep **Public**. In **Settings → Membership → Access**, change **Who should be able to subscribe to your site?** and save. Reload to check the saved choice. The setting is independent of the private site code, post visibility and comment access.

On a disposable publication with local mail capture, try a free signup while **Public** is selected. Then select **Invite-only**, **Paid-members only** or **Nobody**. New free signup requests are refused, including requests for existing addresses. Existing members can still use **Sign in** under **Invite-only** and **Paid-members only** (and direct `signin` API requests remain accepted under **Nobody**). A signup link issued before the change can still create a member. Returning to **Public** permits new requests.

On a [private site](../migration/remediation/G12k-restricted.md), **Public** lets visitors subscribe or open the access code dialog. Under the other three policies, visitors enter the code directly on the page. Signed-in members always see the inline code form until they have site access. Changing who can subscribe leaves the site code in place.

The [signup comparison](../migration/remediation/G15h.md) covers ordinary free requests, and the [reader comparison](../migration/remediation/G15h-readers.md) covers Source 1.7.7 and Portal controls without Stripe. Under **Invite-only**, Source shows guests only **Sign in** in navigation while Portal blocks signup with an invite-only notice and hides the sign-up switch. Under **Paid-members only** without Stripe, Source keeps **Subscribe** and inline signup forms (which report the paid-only error) while Portal blocks signup and hides the sign-up switch on sign-in. Under **Nobody**, Source omits member navigation, the Landing hero, footer signup and `#/portal*` navigation for both guests and signed-in members. Paid checkout and gift redemption remain separate work.

Apply [migration 0031](../packages/database/migrations/0031_portal_and_email_settings.sql) after 0030. With **Public** saved, open **Signup portal → Customize**. Turn off **Display name in signup form**, save and reopen the signup form as a guest. It should ask for an email address alone. This build supports the name option in the Portal designer.

Under **Email**, the **Newsletter sending** switch saves immediately. Turning it off clears the default recipient filter. Saving **Nobody** instead disables both **Customize** and the switch while preserving the saved name and recipient preferences. Select **Subscription access** in either warning to return to Membership. Saving **Public** restores the [previous controls](../migration/remediation/G15h-controls.md).

The [newsletter directory](../migration/remediation/G15h-directory.md) stays available under **Nobody** when the saved preference is on. Select **Active** or **Archived** and open **Add newsletter**. **Cancel** leaves the publication unchanged. To create a list with the current Worker, turn off **Opt-in existing subscribers** first. Bulk enrollment, reordering and editing are still unavailable.

Turning **Newsletter sending** off removes the default directory. To try Ghost’s alternate layout on a disposable Worker, set the optional variable `ADMIN_EMAIL_AUTOMATIONS` to the string `"true"`. This selects the **Newsletters & automation emails** panel only. **Automation emails** stays visible while sending is off. Selecting **Newsletters** after re-enabling sending restores the directory. Designing or running automations is still unavailable.

**Nobody still allows immediate newsletter submissions through the Admin API.** Despite the settings warning, in the [local delivery comparison](../migration/remediation/G15h-delivery.md) Ghost and the Worker kept existing subscriptions and submitted the selected newsletter to its subscribers. For web-only publication, omit both `newsletter` and `email_segment` on a fresh draft. The [editor](../migration/remediation/G15h-editor.md) locks immediate publication to the web under Nobody.

Changing to **Nobody** [during an immediate send](../migration/remediation/G15h-in-flight.md) leaves the edition in progress. If the local provider explicitly refuses one recipient, the Owner can retry under **Nobody**. Only the refused address receives another attempt. With a [scheduled newsletter](../migration/remediation/G15h-scheduled.md), switching to **Nobody** before the deadline also leaves existing subscriptions and the request to send intact.

When [republishing a post with a submitted email](../migration/remediation/G15h-republication.md), the editor offers web publication only. Under **Public** with **Newsletter sending** enabled, it shows the original subscriber count. **Nobody** hides that row. The Owner lands on Post analytics with a confirmation that describes the earlier send. Republishing does not send that edition again. [Failed submissions](#test-newsletter-delivery) follow a separate retry path.

## Set the default audience for new posts

Apply [migration 0030](../packages/database/migrations/0030_default_content_visibility.sql) after 0029. In **Settings → Membership → Access**, set **Who should have access to new posts?** to **Public**, **Members only**, **Paid-members only** or **Specific tiers**. For the last option, select the tiers and save. Reload to check the selection. Changes to this setting leave existing articles and signup policy alone.

Open a new post or page. An untouched audience follows the publication setting at the first save. A writer can also choose an audience before entering a title. Before publishing a restricted article, check the saved audience and tier list. [The comparison with Ghost](../migration/remediation/G15i.md#removing-a-default-tier-on-creation) found a difference when a writer removes one of two tiers on the first save.

## Restrict a post to a paid tier

Apply [0016_tiers.sql](../packages/database/migrations/0016_tiers.sql) after 0015 as a single local D1 batch. Existing members start free. The default paid tier takes the site's name when available. Use a [disposable publication](../packages/parity/README.md#compare-paid-tiers-and-access) and two separate browsers for staff and readers.

1. As Owner or Administrator, open **Settings → Tiers → Manage**. Choose **Add tier**, name it, set a currency and enter monthly and yearly prices. For USD, enter `8` in Admin or `800` in the Admin API. Save the tier.
2. Open **Post settings → Post access**. Choose **Paid-members only** for any paid tier or **Specific tier(s)** and select the new tier. Save the draft or choose **Update** on a published post. A public preview divider in the body makes the preceding content visible to everyone. Without a divider, a locked article shows no body. Keep titles, explicit excerpts and sharing fields suitable for public display.
3. In **Members**, open a free reader and choose **Add complimentary subscription**. Select the tier and confirm. Reload the same article as that reader. **Remove complimentary subscription** locks the article on the next request. These changes preserve newsletter choices.

When [creating a tier](../migration/remediation/G16d-null-trial-create.md) without a connected provider, omit `trial_days` or set it to `null` for a zero-day trial. To [clear an existing trial](../migration/remediation/G16d-clear-trial.md), send `{"tiers":[{"trial_days":null}]}` to `PUT /ghost/api/admin/tiers/{id}/`. A fresh read returns `trial_days: 0`. Omitting the field on an edit preserves the previous length. Existing customer subscriptions were outside the comparison.

The Admin API accepts one active paid tier in `PUT /ghost/api/admin/members/{id}/` using `{"members":[{"tiers":[{"id":"TIER_ID"}]}]}`. An empty `tiers` array removes the staff grant. The grant has no expiry and creates no charge. Provider subscriptions have their own lifecycle. A keyed Content API request always gets the public view. Keep UUID preview URLs private. See [G06](../migration/gaps.md#g06) and [G16](../migration/gaps.md#g16) for the tested boundaries.

## Check billing events

Apply [0017_paid_subscriptions.sql](../packages/database/migrations/0017_paid_subscriptions.sql) after 0016 in one local D1 batch. Use the [subscription comparison](../packages/parity/README.md#compare-subscription-changes) to provision a synthetic customer and tier links, send signed events and inspect the same signed-in account after each change. The harness generates its own `STRIPE_WEBHOOK_SECRET` and uses `STRIPE_API_URL` on a loopback publication. Leave real credentials out of the test.

The Worker receives `POST /members/webhooks/stripe/` and checks the [signature over the original request body](https://docs.stripe.com/webhooks#verify-events-are-sent-from-stripe). For an existing customer it retrieves the current single-item subscription before changing access. A cancellation scheduled for the period end preserves access. A canceled subscription stays in Admin history and no longer unlocks a page. **Account** displays the current plan. These views cannot initiate purchases or change billing.

Outside the loopback fixture, retrieval requires a separate `STRIPE_RESTRICTED_KEY` for subscription reads at the fixed Stripe origin. This path has no live verification. Customer enrollment, product provisioning and checkout remain open. See [G09](../migration/gaps.md#g09) and [G16](../migration/gaps.md#g16).

## Preview a newsletter

Apply [0018_newsletter_audience.sql](../packages/database/migrations/0018_newsletter_audience.sql) after 0017. The migration preserves newsletter preferences, adds a separate delivery suppression flag and allows posts to store a custom email subject.

In the post editor, open **Publish** and expand the subscriber row when newsletter sending is available. Choose a newsletter and select Free, Paid with billing configured or **Specific people** with multiple paid tiers. The count excludes unsubscribed and disabled addresses and counts each member once. Only an Owner, Administrator or Super Editor can see counts. Close the dialog to keep the draft. The editor remembers the newsletter on this device. Reopening Publish starts with the saved recipient preference, which normally follows the post's access settings.

Open **Preview → Email** to see the free member view. When [paid memberships are off](../migration/remediation/G15e-free-preview.md), this is the only audience for Email preview and Test, even if you have saved tiers. When paid memberships are on, use **Preview as** to compare free and paid views or select a tier. Switch between desktop and phone. A public preview divider on a paid or tiered post marks where the email asks ineligible readers to upgrade. Without a divider, the preview includes the full body. Email-only cards stay off the website. The subject defaults to the title and can be set with `email_subject` on the Admin posts API. See the [isolated preview checks](../packages/parity/README.md#compare-newsletter-audience-and-email-preview).

As Owner on a saved draft, use **Preview → Web → Preview as** to see the article as a public visitor or a member. With paid memberships enabled you can also choose **Paid member** or a specific tier. The [Web preview](../migration/remediation/G15e-web-share.md) and **Share → Copy preview link** or **Open in new tab** use the same audience. Switching to [Email](../migration/remediation/G15e-share.md) keeps the tier or changes Public visitor to Free member. Selecting Free member clears the tier from the link.

**Only give preview links to trusted readers.** Anyone with the draft link can change the audience in the URL and view protected text. Sharing leaves the post in draft and sends no email.

On a [shared draft](../migration/remediation/G06b-preview-readers.md), the selected audience determines how much of the draft appears. The subscription prompt and **Read more** cards use the reader’s current session. For example, a signed-out reader viewing a free preview of a tiered draft sees **Subscribe now** and **Sign in**. A signed-in reader opening the same link sees **Upgrade your account**. The links identify Portal destinations. Worker previews run without scripts and do not open a Portal dialog.

With commenting enabled, Source leaves room for the discussion margin before **Read more** on a full draft. The Worker shows discussion controls only on the published article and only to readers with access. See the [comparison with Ghost](../migration/remediation/G05f-read-more.md) for the effect of blocking external scripts and the differences in form layout.

On the [disposable delivery setup](#test-newsletter-delivery), an Owner, Administrator, Editor or Super Editor can choose **Test** beside **From**. The address starts with the signed-in staff email. Enter a single synthetic `@example.test` address and press Enter or **Send**. Check the confirmation and press Escape to return to **Test**. An Author can preview without sending. The [draft test comparison](../migration/remediation/G15e-test-send.md) checks the private draft, the selected list and the absence of a newsletter edition.

To change the [draft subject](../migration/remediation/G15e-subject.md), open **Preview → Email** and select the Desktop preview device. This also works in a narrow browser. Mobile displays the subject as text. Press Enter or move focus out of the field to save. Clear it to use the post title again. The limit is 300 characters. **Test** stays unavailable until edits are saved. If a long subject prevents Preview from opening, shorten it on the error screen and press Enter.

If the server [refuses a subject save](../migration/remediation/G15e-refusals.md), the field keeps your text. Correct a validation error and press Enter again. If someone else edited the post, copy your changes before reloading to see the newer version. If the post was deleted, copy anything you want to keep into a new draft. In both cases, editing the subject again cannot overwrite or recreate the post.

If [Test reports a refusal](../migration/remediation/G15e-test-refusals.md), the address stays in the form. Check the explanation before pressing Enter to try again. A new attempt can send another message. If someone deleted the draft, clearing the subject can make **Test** available again. Sending then reports “Post not found.” Copy any text you need into a new draft.

## Test newsletter delivery

Apply [migration 0032](../packages/database/migrations/0032_scheduled_newsletters.sql) after 0031. To [schedule an article with a newsletter](../migration/remediation/G15h-scheduled.md) on the disposable site, send `PUT /ghost/api/admin/posts/{id}/?newsletter={slug}` as Owner. In `posts[0]`, include the draft’s latest `updated_at`, `status` set to `scheduled` and a future `published_at` in UTC. Omit `email_segment` to select all eligible subscribers of that list. Check the saved `newsletter`, `email_segment` and null `email`. A manual publication or the due tick creates the edition. **Closing signup does not cancel this send.**

To [cancel before publication](../migration/remediation/G08f-reschedule.md), send `PUT /ghost/api/admin/posts/{id}/` with just `status` set to `draft` and the latest `updated_at` in `posts[0]`. Check that the saved post is a draft with a null newsletter and email. The old date remains when omitted. To send to a different list later, schedule the draft again with the new slug, a new date and the returned revision.

To [move the deadline and keep the list](../migration/remediation/G08f-deadline.md), send the same PUT while the post is scheduled. Include only the new UTC `published_at` and latest `updated_at` in `posts[0]`. Omit newsletter query options. Check the new date, scheduled status, selected newsletter and null email on a fresh read. If submission later fails, check the edition’s retry eligibility before retrying it.

In the [local overlap check](../migration/remediation/G08f-overlap.md), two simultaneous triggers for the same scheduled post produced one article and one newsletter. After submission, replay left the edition and its recipient count unchanged. A separate [local restart check](../migration/remediation/G08f-restart.md) verified that the saved schedule survives an application restart before the deadline. Both checks use local receivers. Hosted contention and recovery during submission remain unverified.

Apply [0019](../packages/database/migrations/0019_newsletter_delivery.sql) after 0018 in one local D1 batch. The [delivery comparison](../packages/parity/README.md#compare-newsletter-delivery) sets up a disposable publication, `NEWSLETTER_QUEUE` and a separate `BULK_MAIL_URL` for you. Only loopback publications and the loopback provider’s `/bulk-mail/` endpoint are supported. The Worker submits only synthetic `@example.test` addresses. Leave live credentials out of this setup.

For a [test send from a draft](../migration/remediation/G08f-test-send.md), sign in as Owner, Administrator, Super Editor or Editor on the disposable publication. POST `{"emails":["proofreader@example.test"]}` to `/ghost/api/admin/email_previews/posts/{id}/`. A 204 means the local receiver accepted one test with a `[TEST]` subject. Repeating the request sends another test. Use GET to preview without sending. All POST attempts count toward the same site limit, including validation and permission failures. Test messages contain private draft content and a preview link. Keep the receiver local and its contents private.

1. As Owner, open a public draft and choose **Publish**. With the local receiver, default settings and subscribers on the active list, **Publish and email** starts selected. Check the list, audience and final count before confirming **Publish & send, right now**. Choose **Publish only** for web publication without email. With subscription access set to **Nobody**, the editor locks **Publish on site** and hides recipients. The [direct Admin API](../migration/remediation/G15h-delivery.md) still accepts an explicit newsletter request. The editor schedules web publication only. Pages stay web only.
2. Watch the editor’s delivery report or reopen the post and choose its status. **Email submitted** means the provider accepted the messages. No inbox delivery or tracking event is implied. Use the signed one-click link from the captured message to unsubscribe from just that list.
3. For a partial failure, choose **Retry sending email** as an Editor, Super Editor, Administrator or Owner. Only known failures can be retried. Republishing can also resume those failures. An uncertain outcome blocks retry because the provider may have accepted the message. Reconcile the attempt with the provider before considering a new send.

The [outbox](../packages/database/README.md#newsletter-delivery) keeps recipients and the published content in D1. The queue carries the email ID. The minute trigger checks for missed work. Keep captured messages, links and the disposable database private. See [G08](../migration/gaps.md#g08) for limits.

## Moderate post comments

Apply [0020](../packages/database/migrations/0020_comments.sql) after 0019 on a disposable local publication. Existing publications start with commenting enabled for all members. The [discussion comparisons](../packages/parity/README.md#compare-post-discussion-and-moderation) supply a post, separate reader and staff sessions, a local mailbox and complimentary access.

1. As Owner or Administrator, open **Settings → Access**. Set **Who can comment on posts?** to **All members**, **Paid-members only** or **Nobody** and save. Turning comments off hides the discussion and stops reader access without erasing previous posts or resetting counts.
2. Open the article in a separate browser as a member. Post a comment, reply, vote and edit or delete your own text. Another member can report the comment. A staff session alone cannot post as a member, even with the same email address.
3. As Owner, Administrator or Super Editor, open **Comments**. Filter by **Reported**, hide a comment and reload the public page. A hidden parent keeps its visible replies. Choose **Show** to restore the parent. Pinning is available on top-level comments.
4. Choose **Disable commenting** from the comment menu. You can also hide all previous comments by that member. A suspended reader can still report another member's comment. **Enable commenting** restores participation. Use **Show** separately for hidden comments. The dialog records the originating comment as the reason. The Admin API also supports a reason and an expiry time.

On a public article, guests can tab between **Sign up now** and **Sign in** in the [discussion prompt](../packages/parity/README.md#compare-discussion-prompts). Press **Space** or **Enter** to open Portal. With commenting limited to paid members, a free reader sees **Upgrade now**. Without a paid plan for sale, Portal explains that no paid plans are available. The reader can still read the discussion.

On a [saved comment](../packages/parity/README.md#compare-a-saved-comment-and-its-author-menu), choose the ellipsis beside Reply. As its author, press **Space** to open the menu, then **Tab** through **Copy link**, **Edit** and **Delete**. Press **Escape** to dismiss it. Copy link leaves the article’s query string out of the shared address. The timestamp takes you to the comment on the current page and keeps the query string.

To [report another member’s comment](../packages/parity/README.md#report-a-question-or-direct-answer), open the ellipsis beside their question or answer. Choose **Report comment** on desktop or **Report** on a phone. Choose **Cancel** to go back without sending. To confirm, choose **Report**. The button shows **Sending** and then **Sent** before the panel closes. Staff can find the comment under **Reported**. Reporting alone leaves the discussion visible.

Apply [migration 0033](../packages/database/migrations/0033_comment_reports.sql) after 0032. In **Admin → Comments**, select the red flag to [open a report](../packages/parity/README.md#open-a-report-in-admin-comments). Check the answer and article at the top and the reporter below. Older reports have no recorded time and show **Unknown**. Choose **OK**, press **Escape** or click outside to close. The gray zero is informational.

To [open the reply thread](../packages/parity/README.md#open-a-reply-thread-in-admin-comments), select a positive reply count or focus it and press **Enter**. The panel shows the post, the selected comment and direct responses. Choose **Close**, press **Escape** or click outside to return to the list. Check the flag in the main list for reports. The selected comment can show zero reports in the panel even when the list shows one.

To [see what a reply refers to](../packages/parity/README.md#follow-reply-context-in-admin-comments), follow the text after **Replied to** in the main list. A direct answer takes you to the question. A response to that answer takes you to the answer itself. The link shows one line even when the message is longer. Use **Back** to return to the list.

To [move between threads](../packages/parity/README.md#navigate-inside-the-thread-panel), open a question and select the reply count beside an answer in the panel. You’ll see the answer and its direct responses. Follow **Replied to** above the answer to read the question again. **Back** retraces each visit. **Escape** closes the panel, and **Back** can still reopen the preceding thread.

To [read a reply on the site](../packages/parity/README.md#open-an-admin-reply-on-source), open **Comment actions** on that message in the thread panel and choose **View on post**. A new tab opens the article and briefly highlights the reply. Close the tab to return to the same menu button. An owner signed in only to Admin still sees the invitation to join the discussion. The owner can copy the link and open Admin from the discussion menu.

To [return to one reply in Admin](../packages/parity/README.md#return-to-admin-from-a-source-reply), choose **View in admin** in that reply’s discussion menu. A new tab shows the selected message, its parent snippet and its own counts. **Show all comments** opens the default list, newest first. Browser Back returns to the selected message. The default list covers up to 3,660 days through today in UTC. A direct link looks up the message by ID without that date limit.

If you just hid a reply, you can still [open it in Admin](../packages/parity/README.md#open-a-hidden-reply-in-admin) from the same article. The message is dimmed. The **Hidden** badge, **Show** button and counts remain easy to see. Close the new tab and choose **Show comment** on the original article to restore the reply.

Choose the reply count to [open the hidden answer’s thread](../packages/parity/README.md#open-the-hidden-answer-thread). The published response remains fully visible. Close the panel to return to the selected answer. Check its report count in the list. The thread detail omits that count and the panel displays zero.

Choose **Show** beside the answer to [restore it from the thread](../packages/parity/README.md#restore-a-hidden-answer-from-the-admin-thread). The panel stays open. The list keeps the original report. Readers who reopen the article see the restored answer immediately. If you left the article open on **Hidden for members**, reload that tab to refresh the count and controls.

To [hide a reply on Source](../packages/parity/README.md#hide-and-restore-a-reply-on-source), use an owner account signed in only to Admin. On the article, open the ellipsis beside the reply and choose **Hide comment**. Readers who reopen the article see a placeholder if the reply has a visible response. The response stays visible. A reply with no responses disappears. Keep the staff tab open. The dimmed reply says **Hidden for members**. Choose **Show comment** from its menu to restore it.

To [moderate a reply by keyboard](../packages/parity/README.md#moderate-an-answer-by-keyboard), tab to **More actions** after **Reply**. For a hidden reply, **More actions** follows the timestamp. Press **Enter** to open the menu, then **Tab** to **Hide comment** or **Show comment** and press **Enter**. To cancel from either action, press **Escape**. One **Shift+Tab** returns to **More actions** in Chrome.

When the hidden answer has a visible response, [reopen the plain article as the owner](../packages/parity/README.md#revisit-a-hidden-source-answer) to see the dimmed answer and its links. Reloading a link to that answer shows an unavailable notice instead of the answer text. The author name, **Hidden for members**, menu and nested response remain. Choose [**Show comment** on Source](../packages/parity/README.md#show-a-hidden-answer-from-its-reloaded-source-link) to restore the answer and both links. The unavailable notice stays until you reload the article. The restored answer then highlights briefly. You can also choose **View in admin**, follow the reply count and choose **Show** beside the answer.

To [hide or show the question](../packages/parity/README.md#hide-and-show-a-question-on-source), open its own menu on Source. While the question is hidden, the owner sees it dimmed and readers see a placeholder above both replies.

As the owner signed in only to Admin, you can [return to a hidden question with visible replies](../packages/parity/README.md#return-to-a-hidden-question-on-source). Open the plain article to read the dimmed question. If you reload the question link, you’ll see an unavailable notice in place of the text. In either case open the menu beside **Hidden for members** and choose **Show comment**. The question returns immediately. Reload its link to clear the notice and highlight the restored question.

For a [question without replies](../packages/parity/README.md#revisit-hidden-questions-without-replies), reopen the plain article. In a single-page discussion, the owner can choose **Show comment** even when the count is zero. Readers see no row for that question until the owner restores it. Use Admin for discussions spanning multiple pages.

If you [open a link to that hidden question](../packages/parity/README.md#reload-a-hidden-question-link-without-replies), the notice says “The linked comment is no longer available.” Even the owner sees no menu for that question. Open the article without the fragment in another tab to restore it. Reload the original link to see the question highlighted.

If you hide a question and then its only answer, readers see an empty discussion. As the owner signed in only to Admin, reopen the plain article to see both dimmed messages. [Show the answer first](../packages/parity/README.md#restore-the-only-answer-before-its-hidden-question) and readers will see it under “This comment has been hidden.” Choose **Show comment** on the question to restore its text and byline too.

If you [show the question first](../packages/parity/README.md#restore-the-question-before-its-only-answer), readers see the question alone. The answer stays dimmed for you. Open its menu in the same tab and choose **Show comment** to restore it. Readers can now see both messages.

As the owner signed in only to Admin, open the menu on a published top-level question and choose [**Pin comment**](../packages/parity/README.md#pin-and-unpin-a-published-question-on-source). In **Best**, the question moves above newer questions with its replies. Readers see **Pinned** beside the timestamp. Choose **Unpin comment** from the same menu or activate the label to return the question to its usual position.

With [two published pins](../packages/parity/README.md#repeat-one-of-two-published-pins-on-source), the question pinned most recently comes first. Repeating the first pin through the Admin API leaves that order intact. Unpin either question to leave the other at the top.

If you [hide the pinned question](../packages/parity/README.md#hide-and-restore-a-pinned-question-on-source) and reopen the plain article, the dimmed question stays first in a single-page discussion. Readers see its visible replies under a placeholder in ordinary **Best** order.

To [restore the last reply](../packages/parity/README.md#return-to-a-hidden-last-reply-on-source) after leaving the discussion, sign in to Admin and open the article without a comment link. Look for **Hidden for members** below the answer. Open the dimmed reply’s menu and choose **Show comment**. Until then, readers see the question and answer and the count excludes the hidden reply.

If you [reload the link to that hidden reply](../packages/parity/README.md#reload-a-hidden-last-reply-link-on-source), even the owner sees “The linked comment is no longer available.” The reply and its menu are missing. Open the plain article in another tab to restore the reply. Reload the original link to see the reply highlighted again.

When you [sort a discussion with a hidden pin](../packages/parity/README.md#sort-a-hidden-pin-on-source), the dimmed question stays first for staff in **Newest**, **Oldest** and **Best**. Its menu still offers **Show comment**. For readers, the placeholder moves with the selected order and keeps its visible replies.

You can [change the pin while the question is hidden](../packages/parity/README.md#change-the-pin-on-a-hidden-source-question). Open the menu beside **Hidden for members** and choose **Unpin comment** or **Pin comment**. Only staff see the change in order. Choose **Show comment** to make the question and its current pin visible to readers again.

To [suspend the answer’s author](../packages/parity/README.md#moderate-a-reported-answer-in-admin), open the ellipsis on that answer and choose **Disable commenting**. Check the name before confirming. Leave **Hide all previous comments** clear to keep the discussion visible. Canceling resets the checkbox. The crossed-out speech bubble marks the member’s comments until you choose **Enable commenting**. Both actions keep the report.

Checking [Hide all previous comments](../packages/parity/README.md#hide-previous-comments-across-articles) also hides the member’s published comments on other articles. A visible response stays below a placeholder for the hidden answer. **Enable commenting** lets the member post again. It leaves those comments hidden. Use **Show** on an individual comment to restore it.

For a [temporary suspension](../packages/parity/README.md#let-a-commenting-suspension-expire), send a JSON POST to `/ghost/api/admin/members/{id}/commenting/disable/` with a `reason`, a future ISO timestamp in `expires_at` and `hide_comments: false`. After expiry the member can post again without staff intervention. Read `can_comment` for current permission. The member record keeps `commenting.disabled: true`, `disabled_reason` and `disabled_until` even after a successful post.

A member whose [commenting is disabled](../migration/remediation/G15d-suspended-report.md) can still report another member’s answer. Reopen the article after a permission change. The notice includes **Contact support**. Earlier likes remain visible. The member cannot change them, reply or edit their own comments while the suspension is active.

Apply [migration 0034](../packages/database/migrations/0034_members_support_address.sql) after 0033. **Contact support** defaults to `noreply` at the publication domain. To change it, an Owner or Administrator can send `{"settings":[{"key":"members_support_address","value":"help@example.test"}]}` to `PUT /ghost/api/admin/settings/`. Use a public contact address. The self-hosted publication saves it immediately without sending a verification message. The Content API returns the saved value and the full `support_email_address`. Reopen the article as the suspended member and tab to [the support link](../packages/parity/README.md#check-the-support-address-for-suspended-commenters). The newsletter sender stays separate. [Portal account links](../migration/remediation/G15d-support-address.md#support-in-portal) still use the default.

Apply [migration 0035](../packages/database/migrations/0035_publication_timezone.sql) after 0034 on every local database before running the updated Worker. The publication timezone defaults to `Etc/UTC`. Use the [Admin timezone comparison](../migration/remediation/G07b-timezone-save.md#reproduce) to verify a saved zone after a fresh login. The editor and non-UTC scheduling still need separate verification.

Apply [migration 0036](../packages/database/migrations/0036_publication_locale.sql) after 0035 before starting the Worker. Run the local D1 migration command above with the same persistence directory as the publication. New and existing publications start with locale `en`. The [Admin locale comparison](../migration/remediation/G05e-admin-locale.md#reproduce) verifies the saved value after a new login. With `de`, built-in Source sets the [guest document language and discussion sign-in button](../migration/remediation/G05e-source-language.md) to German. Other discussion labels still use English.

Apply [migration 0037](../packages/database/migrations/0037_staff_comment_notifications.sql) after 0036 on each local D1 database. Run the local D1 migration command above against the same persistence directory before starting the updated Worker. Staff Comments notices default to enabled. The [Admin API comparison](../migration/remediation/G15b-staff-comments-api.md#reproduce) checks a saved change after a fresh sign-in.

Apply [migration 0038](../packages/database/migrations/0038_announcement_settings.sql) after 0037 in the same local D1 directory before starting this build. An Owner or Administrator can save [announcement settings](../migration/remediation/G17c-announcement-settings.md) through the Admin API. Use `GET /ghost/api/admin/settings/?group=announcement` to check the saved content, serialized audience list and background. Public settings omit these fields. Saving the notice does not display it on the Worker.

Apply [migration 0039](../packages/database/migrations/0039_staff_recommendation_notifications.sql) after 0038 in that same local directory. The [staff Recommendations check](../migration/remediation/G15b-recommendations-storage.md#reproduce) saves the preference through the Admin API and reads it from another session. Comments keeps its existing value. This migration does not send notifications.

To [inspect an earlier draft](../migration/remediation/G15c-saved-preview.md), wait for the post to finish saving, then open **Post settings → Post history**. Select a version to read its title and plain text. Press Escape to return to the settings row. The current draft stays in place. This view cannot restore an earlier save or render rich cards.

To [end one member’s sessions](../migration/remediation/G16c-member-actions.md), open **Members**, select the member and choose **Actions → Sign out of all devices**. Verify the member before choosing **Sign out**. Cancel leaves current sessions active. The action keeps the account, subscriptions and outstanding sign-in links.

Choose **Edit** to [correct a saved question](../packages/parity/README.md#compare-edits-to-a-saved-comment). The caret starts at the end. Clearing the field disables **Save**. **Cancel** and **Escape** discard the change. **Save** updates the paragraph. In Chrome, **Ctrl+Enter** inserts a line break and saves. The byline shows **(edited)** and the reply stays visible.

For a question or direct answer with [one link in a single paragraph](../packages/parity/README.md#edit-words-after-a-link), replace the words after the link and choose **Save**. The underlined label should still point to the same destination. Reload as the other subscriber and check the link and any replies.

If your question or answer is one plain paragraph with [two links that share a label](../packages/parity/README.md#edit-between-and-after-two-links), you can edit the words between or after them and choose **Save**. Both links keep their destinations when you reopen the comment and edit it again. An inserted line break or other formatting can still cause links to disappear.

Follow the timestamp link to [your own question or answer](../packages/parity/README.md#edit-a-highlighted-comment). You can choose **Edit** as soon as the text is highlighted. The editor keeps the link and leaves out the yellow highlight. If you save quickly, the revised text stays highlighted for the rest of the original interval. Waiting for the highlight to fade before editing gives the same saved result.

After saving a linked question with **Ctrl+Enter**, reopen **Edit**. Press **Left Arrow** once to edit the words before the break, or start typing on the empty second line. Save, reload and edit the second line again. The link on the first line and the line break should survive both saves.

In a question with [a saved quote followed by a paragraph](../packages/parity/README.md#edit-after-a-saved-quote), choose **Edit**. If the paragraph ends in a line break, press **Left Arrow** once before revising the last word. Choose **Save**. The accent bar should still mark just the quoted paragraphs. Check that the answer stays in place and only the question shows **(edited)**, even on an unchanged save.

On a published article, choose **Reply** under a question to [answer it](../packages/parity/README.md#compare-a-first-reply). The editor opens under your name. **Cancel**, **Escape** in the field or choosing **Reply** again closes it. Send with **Add reply** on desktop or **Reply** on a phone. In Chrome, **Ctrl+Enter** adds a line break before sending. On a plain article URL the new reply appears under the question with a brief highlight.

When you [answer one of two questions](../packages/parity/README.md#compare-reads-after-posting-a-reply), the count increases by one and the questions stay in order. If the author edited the other question while you were reading, reload the article to see the new wording and **(edited)** beside its timestamp.

If the question already has one answer, your reply appears below it once, even when the [first list of replies](../migration/remediation/G15d-stale-replies.md) still shows only the earlier answer.

To [respond to an answer](../packages/parity/README.md#compare-a-reply-to-a-reply), choose **Reply** directly below it. Check the one-line preview under your name to confirm which answer you’re replying to. Your response appears one level below that answer.

Open a [comment link](../packages/parity/README.md#compare-replies-from-comment-links) to highlight a question or answer. When you reply, the page brings your new response into view without highlighting it. The address still points to the original comment. Reload to return to it.

A [link to a missing comment](../packages/parity/README.md#compare-unavailable-comment-links) brings you to a notice above the invitation or comment field. The same applies to a hidden or deleted comment without replies. The address stays the same. If staff restore the comment, reload the link to see it highlighted.

If a [question still has an answer](../packages/parity/README.md#compare-links-to-questions-with-visible-answers), a placeholder shows where the hidden or deleted question was. Its link leads to the notice. The answer’s link still goes directly to the answer and highlights it. The count includes only published comments.

If you opened the unavailable question first, [following the answer on the same page](../packages/parity/README.md#follow-an-answer-from-an-unavailable-question) leaves the notice above the discussion. The answer comes into view and its highlight fades. If you wrote the answer, [editing it here](../packages/parity/README.md#edit-an-answer-after-following-its-link) keeps your place and leaves the notice visible. Reload the answer’s address to see the revised text highlighted without the notice.

When you open [a question or answer beyond the first 20 threads](../packages/parity/README.md#follow-a-question-beyond-the-first-page), Source loads the discussion in order through the page containing that question. The link highlights just the text you followed. **Load more** shows how many threads remain. Selecting it keeps you at the newly loaded comments. [Editing the linked answer](../packages/parity/README.md#follow-an-answer-beyond-the-first-page) keeps the loaded pages open. Reloading highlights the revised answer.

When you open [a link to a reply on page two](../packages/parity/README.md#wait-for-a-linked-answer-on-page-two), the discussion shows a spinner until the questions and the reply are ready. The reply comes into view with a temporary highlight. Using **Load more** on an open discussion keeps the existing messages visible.

If you [switch to `#ghost-comments` while that page is loading](../packages/parity/README.md#return-to-a-linked-answer-while-page-two-loads), the original reply still comes into view. The address keeps the last fragment you chose. Returning to the reply link before loading finishes uses the same page request.

When you [post a new question after following a link](../packages/parity/README.md#post-a-question-after-following-a-comment-link), the new question appears above the threads you already loaded. The page moves to your question and the address keeps the original link. Reload to return to the linked message. If you started without a link, your new question gets a temporary highlight.

If the [linked question is unavailable](../packages/parity/README.md#post-a-question-from-an-unavailable-link), the notice stays above the editor when you post. Your new question gets a temporary highlight. Reloading the same address shows the notice again with your question still first.

You can also [edit your own question before posting](../migration/remediation/G15d-edit-submission.md). **Save** keeps your place and adds **(edited)** beside the timestamp. The notice stays visible. Posting a new question still highlights it briefly, and reloading keeps both the revision and the new question.

When you [load more questions after posting](../packages/parity/README.md#load-more-questions-after-posting), the last question you read stays in place. Each new thread appears once, even if the server returns a question from the previous page. Reloading the plain article from the end of the discussion brings the editor and your new question back into view. Reloading a comment link returns to that comment.

If you [click **Load more** twice while waiting](../packages/parity/README.md#repeat-load-more-while-waiting-for-a-discussion-page), both clicks request the same page. The first successful response adds the threads. The other response leaves your place and the remaining count unchanged.

You can [choose **Oldest** while **Load more** is still waiting](../packages/parity/README.md#sort-while-load-more-is-pending). The list dims until the sorted page arrives. If the earlier page arrives last, Ghostflare keeps the sorted questions. Ghost 6.85.0 can show the previous order under the new label and leave one question out of reach. [This difference needs a decision](../migration/remediation/G15d-pending-sort.md#late-page-decision).

After the highlight fades, [choose Newest or Oldest](../packages/parity/README.md#sort-a-discussion-after-following-a-link) to see the first 20 questions in that order. The page stays at the sorting menu and the address still points to the original message. Reload to return to **Best** and see that message highlighted again.

If you [follow a link on the same article](../packages/parity/README.md#follow-a-link-to-an-unloaded-thread-on-the-same-page) to a question or answer on page two, the address changes and you stay in place. Choose **Load more** to see the message centered and highlighted. If you follow the link while that page is loading, the message comes into view as soon as the page arrives. If you already visited that link and selected **Newest**, loading the second page again brings the thread back without moving you.

In a [long exchange](../packages/parity/README.md#follow-deep-replies), choose **Read more replies** after the fourth reply on desktop or the third on a phone. The last visible reply appears at the top of the shorter thread. Choose **← Back** to return to that reply in context or **See full discussion** to return to the discussion heading.

Opening [the fifth reply’s timestamp link](../packages/parity/README.md#follow-deep-replies) directly or reloading it centers and briefly highlights that reply. The first message in the focused view is still reply 4 on desktop or reply 3 on a phone. Choosing **← Back** centers that earlier message in the original discussion.

As a subscriber under **All members**, follow **Read more replies** and [answer the sixth reply](../packages/parity/README.md#answer-a-deep-reply). The count increases to eight and the article address stays the same. On desktop the new answer comes into view. On a phone the thread stays in place and a second **Read more replies** link leads to the answer. Opening the new answer’s address in a fresh tab briefly highlights it at either width.

To [edit your answer in the full discussion](../packages/parity/README.md#edit-an-answer-in-the-full-discussion), open the menu beside it and choose **Edit**. The cursor starts at the end. Change the text and choose **Save**. An **(edited)** label appears beside your answer. The response below it stays visible and you keep your place on the article.

If you [edit an earlier answer while another reply is still loading](../packages/parity/README.md#edit-while-a-reply-list-loads), the earlier list can put the old text back on screen after **Save**. Reload to see the saved edit. To keep the revision visible throughout, wait for the new reply to appear before choosing **Edit**.

If the new reply arrives [while you are still typing](../packages/parity/README.md#keep-typing-when-replies-arrive), the Worker keeps your draft and cursor in the earlier answer. Ghost 6.85.0 restores the published text and moves the cursor to the end. Check the wording before choosing **Save**. [This difference is under review](../migration/remediation/G15d-reply-draft.md#draft-loss-decision).

To [edit the fifth reply](../packages/parity/README.md#edit-a-deep-reply), follow **Read more replies** as its author. Open the menu beside that answer and choose **Edit**. Change the text and choose **Save**. The answer gains an **(edited)** label and the sixth reply stays below it. Choose **See full discussion** and follow **Read more replies** again to see the revision in context.

As a guest under **All members**, choose **Reply**, **Like** or **Dislike** on an answer. [The invitation](../migration/remediation/G15d-guest-actions.md) opens above the discussion. Press **Escape** to return to the same action or use the close icon to dismiss it. Neither action posts a reply or casts a vote. **Sign in** passes the selected answer’s address to Portal. The invitation above the full discussion opens sign-in without a specific answer. Returning to the answer after authentication remains open.

With **Paid-members only** selected for comments, [the same actions](../migration/remediation/G15d-paid-actions.md) invite guests to become paid members. **Sign in** still includes the selected answer’s address. A signed-in free member sees only **Upgrade now**. Without a payment provider, Portal opens the plans screen and reports that no paid plans are available.

If a free member voted before that change, the [saved vote](../migration/remediation/G15d-saved-votes.md) stays selected on the next visit. **Remove like** and **Remove dislike** open the upgrade invitation. Dismissing it leaves the vote and the reading position intact.

If an [answer has a response](../packages/parity/README.md#compare-links-to-answers-with-a-visible-response), hiding or deleting the answer leaves the response in its original place. Readers can still follow the response link. The answer’s placeholder has no actions, and the reader API replaces the quoted snippet with `[removed]`.

The [Admin reply list](../packages/parity/README.md#compare-staff-reply-counts) at `GET /ghost/api/admin/comments/{id}/replies/` gives each row a direct reply count, likes, dislikes and reports. Use `?include=count.replies,count.direct_replies` for just the two reply counts. Staff can still read a hidden answer and its snippet. If its author deletes it while the response remains published, everyone gets the answer row with null HTML and `[removed]` in the response snippet.

The [sorting menu](../packages/parity/README.md#compare-discussion-sorting) appears after the second comment, including a reply. **Best** ranks questions by net votes, with newer questions first on a tie. Open the current order with **Space** or **Enter**, tab to **Newest** or **Oldest** and press **Enter**. Replies move with the question. Sorting keeps your unsent text. Reloading clears it and returns to **Best**.

In the [first comment comparison](../packages/parity/README.md#compare-the-first-comment), press **c** or click your initials to start typing. **Escape** leaves your text in place. Choose **Add comment** on desktop or **Comment** on a phone. In the tested Chrome browser, **Ctrl+Enter** sends a line break even from an empty field. The button is inactive on an empty field. Three spaces enable it, but the publication rejects the comment. See the [recovery difference](../migration/remediation/G15d-first-comment.md#whitespace-refusal).

The discussion on a published post can be read through the comments API even when the article requires payment. Source only embeds it for readers with article access. Keep subscriber-only text out of comments. With `include=post`, the reader API returns the published post UUID and omits the article excerpt and body. A reader who saved that UUID can use the preview after withdrawal. Start a separate, never-published draft for private revisions. The Worker stops serving the withdrawn discussion to readers. Ghost still includes its preview link. See [G06](../migration/gaps.md#g06) and [G15](../migration/gaps.md#g15) for access and editor differences. This build does not send comment notifications.

## Review publication traffic

Apply [0021](../packages/database/migrations/0021_analytics.sql) to the disposable local database after 0020. The [analytics comparisons](../packages/parity/README.md#compare-publication-analytics) configure an isolated event collector and reporting service. They need no analytics account. With no provider configured, Source sends no page hits and Admin hides Web traffic.

1. Open **Analytics** as Owner or Administrator. The overview shows unique visitors over the selected period, the latest published post's visitors since publication and a ranking of posts.
2. Choose **Web traffic**. Switch between **Unique visitors** and **Total views**, change the date range, and compare **Posts** and **Pages**. The range includes the current day. Select a post to open its own report.
3. Open **Posts** to check visitor counts across all dates. The action next to a published post opens its report. All staff roles can request counts from the stats API. The reporting credential requires permission to browse members.

The Worker expects an HTTPS reporting origin in `TINYBIRD_ENDPOINT`, a public page-hit collector URL in `TINYBIRD_TRACKER_ENDPOINT`, `TINYBIRD_WORKSPACE_ID`, a stable `TINYBIRD_SITE_UUID` and the server secret `TINYBIRD_ADMIN_TOKEN`. Keep this signing key out of client code, URLs and source control. Set `TINYBIRD_VERSION` to `v2` only for versioned pipes. The local fixture uses HTTP on loopback for both endpoints and the publication. Browsers need access to the collector and permission to query the reporting origin with an Authorization header.

With the bindings present, the publication's `web_analytics` setting defaults to true. To stop collection, an Owner or Administrator can PUT `{"settings":[{"key":"web_analytics","value":false}]}` to `/ghost/api/admin/settings/`. This invalidates cached pages. It does not erase prior reports or invalidate already issued reporting credentials. Page hits can include the member UUID and status, page address, campaign parameters, browser information and country inferred from the browser timezone. Preview pages omit the tracker. See [G10](../migration/gaps.md#g10) for differences and the limits of local verification.

## Use Admin API credentials

Apply [0023](../packages/database/migrations/0023_api_keys.sql) after 0022 before running this build. The public site keeps its original Content API key. Test on a disposable local publication with the [paired client scenarios](../packages/parity/README.md#compare-admin-api-credentials). They use a local mailbox and generate fresh credentials for each run.

The Worker issues credentials through the Admin API. Use a verified staff session on the configured origin for setup. The paths below are relative to `/ghost/api/admin/`.

| Task | Request and result |
| --- | --- |
| Get your own staff credential | `GET users/me/token/` creates it on first use. Join `apiKey.id` and `apiKey.secret` with a single colon. Even an Owner cannot retrieve another person's key. |
| Create a custom integration | As Owner or Administrator, send `POST integrations/` with `{"integrations":[{"name":"Editorial calendar"}]}`. In `integrations[0].api_keys`, the Admin entry's `secret` already includes the ID and separator. The Content entry is for public reads. |
| Retrieve the integration keys | With the same privileges, use `GET integrations/{id}/?include=api_keys`. A read without the include returns metadata only. |
| Replace a secret | Use `PUT users/me/token/` for staff or `POST integrations/{id}/api_key/{keyId}/refresh/` with the integration ID in `{"integrations":[{"id":"…"}]}`. Update the client's credential immediately. Old signatures fail on the next request. |
| Remove an integration | `DELETE integrations/{id}/` invalidates both keys. Existing posts remain. |

Give a server-side client the publication origin and the combined Admin key. For example, with `@tryghost/admin-api` installed in the client project and the environment set privately, run

```js
import GhostAdminAPI from "@tryghost/admin-api";

const api = new GhostAdminAPI({
  url: process.env.PUBLICATION_ORIGIN,
  key: process.env.GHOST_ADMIN_KEY,
  version: "v6.0",
});
const drafts = await api.posts.browse({ filter: "status:draft", limit: 5 });
```

Keep Admin keys and signed headers out of browser bundles, URLs, logs and source control. Signing out of the browser leaves the staff key valid. A role change affects its next request. Integrations can create posts but cannot act as `users/me`, edit publication settings or invite administrators. The Owner supplies the default byline for an integration draft. See [G02](../migration/gaps.md#g02) for scope and remaining differences, including the missing settings screens for managing credentials.

## Download routing files

Use `GET /ghost/api/admin/settings/routes/yaml/` for the default routing file. Authenticated staff and integrations with settings read access can download it. The [routes-only export](../migration/remediation/G11a-active-routes.md) requires an Owner or Administrator session or personal token. Request `GET /ghost/api/admin/exports/download/?components=routes` to get a ZIP containing `routes.yaml` and the current `redirects.yaml`.

Repeating `components=routes` still gives one copy of each file. Select routes explicitly. The Worker has no full or mixed export here. It supports the default collection and taxonomies and the [limited redirect rules](../migration/remediation/G12e-temporary-redirects.md). Custom routes remain unsupported.

## Edit a post with the Admin client

Use the server-side `api` above on a disposable publication. The [client comparisons](../packages/parity/README.md#compare-admin-client-post-edits) follow each revision in Admin and check the public site before and after publication.

```js
const draft = await api.posts.add(
  { title: "Ferry bulletin", html: "<p>Use the east pier.</p>" },
  { source: "html" },
);
const { id } = draft;
const revised = await api.posts.edit(
  { id, updated_at: draft.updated_at, html: "<p>Use the west pier.</p>" },
  { source: "html", formats: ["lexical", "html"] },
);
const live = await api.posts.edit({ id, updated_at: revised.updated_at, status: "published" });
const withdrawn = await api.posts.edit({ id, updated_at: live.updated_at, status: "draft" });
```

Use a fresh object for each edit. The client moves `id` into the URL and removes it from that object. Send the latest `updated_at` with every edit. If the client throws `UPDATE_COLLISION`, read the latest post with `api.posts.read({ id })` and reconcile the changes before saving. Omitting the body retains it. Explicit `lexical: null` clears it.

By default the Admin API returns the editable Lexical document. Ask for `html` or `plaintext` in `formats` to read the rendered body. For HTML input, supply `source: "html"` and use plain paragraphs. Rich HTML imports and legacy Mobiledoc input remain [open](../migration/gaps.md#g03).

## Deliver post webhooks

Apply [0024](../packages/database/migrations/0024_webhooks.sql) after 0023. The [paired tests](../packages/parity/README.md#compare-publication-webhooks) provision a receiver and two disposable publications. Use synthetic content. **Each destination can receive private material**, including withdrawn posts, staff profiles and earlier Lexical revisions.

1. Configure `WEBHOOK_ORIGINS` with the exact trusted receiver origins, separated by commas, without paths or trailing slashes. Leave it unset to disable delivery. HTTPS is required except for a local publication and HTTP receiver both on `127.0.0.1`. The Worker checks the origin on registration and before each send. It never follows redirects.
2. As Owner or Administrator, create a [custom integration](#use-admin-api-credentials). Send `POST /ghost/api/admin/webhooks/` with a `webhooks` array containing one object. Set `integration_id`, `target_url` and `event`. Supply a private, randomly generated `secret` for signed deliveries. An integration key always creates hooks on its own integration. Use a separate registration for each event.
3. Choose `post.published` for publication, `post.published.edited` for live updates and `post.unpublished` for withdrawal. The Worker also accepts `post.added`, `post.edited` and `post.deleted`. An edit can trigger both a general event and a publication event. For direct Admin tag writes, use [`tag.added`](../migration/remediation/G09e-public-tag-delivery.md) for creation and [`tag.edited`](../migration/remediation/G09e-public-tag-rename.md) for changes to a tag that stays public. A rename with the same slug sends the previous name and timestamp alongside the current tag. Internal tags, visibility transitions and tags added while saving a post trigger neither callback.
4. Read `GET /ghost/api/admin/integrations/{id}/?include=webhooks` with the staff session to inspect delivery times, statuses and errors. Keep the response private because it includes signing secrets. Send a partial update in the same envelope to `PUT /ghost/api/admin/webhooks/{id}/` or remove the destination with `DELETE /ghost/api/admin/webhooks/{id}/`. Deleting the parent integration removes all its hooks.

Delivery runs after the post commits. Each receiver has two seconds to respond. There is no automatic retry. By default a failed HTTP response leaves the registration in place, including on 410. Set `WEBHOOK_ALLOW_INTERNAL` to the string `"true"` to reproduce the alternate Ghost transport's handling of HTTP errors. This records the status and removes a destination on 410. The origin restriction still applies. See [G09](../migration/gaps.md#g09) for limits.

## Query published posts

Use the publication origin and its public Content API key from the homepage's `data-key` attribute. The [comparison](../packages/parity/README.md#compare-published-post-queries) runs this client against disposable publications. No new binding or migration is needed.

```js
const client = new GhostContentAPI({ url: origin, key, version: "v6.0" });
const posts = await client.posts.browse({
  filter: "tag:query-fleet+(featured:true,visibility:members)",
  include: "tags,authors",
  fields: "title,slug,url,access",
  order: "featured desc,title asc",
  limit: 10,
  page: 1,
});
console.log(posts.map((post) => post.title), posts.meta.pagination);
```

The key grants the anonymous view, even with a member cookie. Keep titles, custom excerpts, email subjects and sharing fields suitable for public display. **Withdrawal does not revoke a saved preview link.** As in Ghost, the Content API returns the UUID of each published post and page, including members-only entries. A fresh request to `/p/{uuid}/` after withdrawal can show later edits using the preview audience controls. A browser that cached the published redirect may still follow it to the old permalink. Start a separate, never-published draft for private revisions. See [G06](../migration/gaps.md#g06) and the [query limits](../packages/database/README.md#published-post-queries).

## Review newsletter performance

Apply [0022](../packages/database/migrations/0022_newsletter_performance.sql) in one local D1 batch after 0021. Earlier editions keep their submission status and have no historical open or click tracking. Use the [controlled comparison](../packages/parity/README.md#compare-newsletter-performance) to send an edition and replay events. It creates a disposable provider, publication and secret. The newsletter reports work without a web analytics account.

1. As Owner or Administrator, open **Posts** and choose the analytics action beside a published newsletter. Open **Newsletter** to see the submitted audience, unique opens and unique clickers. The editor's delivery dialog also links to the report after submission.
2. Check **Newsletter clicks**. A reader can count toward several links but counts once for the post. A repeated visit to the same link placement leaves the count unchanged. Different placements of the same address have separate counts that the table groups by destination.
3. Open **Analytics → Newsletters**. Choose the newsletter and date range, then switch between **Avg. open rate** and **Avg. click rate**. The ranking shows each edition's rates. Hover over a row to see counts. Both rates use the number sent as the denominator, including later bounces.

Only the [loopback delivery setup](#test-newsletter-delivery) accepts provider events. Set a separate random `NEWSLETTER_EVENT_SECRET` of at least 32 characters in the disposable Worker and local receiver. Keep it out of message content and source control. The receiver posts JSON to `/members/webhooks/newsletter/` with this bearer credential. Supply the submission's `Idempotency-Key` as `messageId`, a UTC ISO `timestamp` and an `event` of `delivered`, `opened` or `failed`. A failure requires `severity` of `temporary` or `permanent`. Only permanent failures increment the report. A 503 asks the receiver to retry the same observation after the indicated delay. Never resend the newsletter to retry reporting.

The provider reports deliveries and opens. Clicks come from following links in the submitted messages. Keep personalized links, captured messages and database files private. The [D1 notes](../packages/database/README.md#newsletter-performance) and [G10](../migration/gaps.md#g10) describe tracking limits.

## Customize Source

Apply [0013_featured_posts.sql](../packages/database/migrations/0013_featured_posts.sql) and [0014_sharing_metadata.sql](../packages/database/migrations/0014_sharing_metadata.sql) after 0012. Apply each migration in one D1 batch. Use the existing `THEMES` R2 bucket. Leave the active theme set to the built-in Source.

As Owner or Administrator, open **Change theme → Customize**. Try **Highlight** with featured posts or **Landing** with your own header text. Switch the preview between desktop and mobile. The preview shows the anonymous homepage. **Save** or Ctrl+S publishes the changes. Activate another theme, return to Source and reopen Customize to check your values. Each theme keeps its own layout. Uploaded themes do not expose the Source controls.

Use the Admin API to set `featured` on a post, `custom_excerpt` on a post or page, or [sharing fields](../packages/database/README.md#featured-posts-and-sharing-metadata) on a post, page or tag. Treat excerpts, canonical links and social cards as public, including on restricted articles. Use a site-relative path starting with one slash or a credential-free HTTP(S) URL. A custom canonical changes the Share link. The JSON-LD article URL remains on your publication.

The default build follows the private reference configuration. To include Open Graph, Twitter cards and JSON-LD, set the Worker variable `USE_STRUCTURED_DATA` to the string `"true"`. The title, description when available and canonical link are independent of this switch. See the [Source comparisons](../packages/parity/README.md#compare-source-settings-and-metadata) for both viewport sizes and the [known limits](../migration/gaps.md#g05).

## Upload a Liquid theme with related posts

In Admin, select **Change theme** in the sidebar as Owner or Administrator. Choose **Upload theme**, select a ZIP and activate it. Give the ZIP a name such as `journal.zip`. Keep `package.json`, `index.liquid`, `post.liquid` and an optional `page.liquid` at its root. The page view falls back to the post template. Use `{"name":"journal","version":"1.0.0"}` for the manifest.

Use this shell in `layouts/default.liquid`.

```liquid
<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><title>{{ site.title }}</title></head>
  <body><header>{{ site.title }}</header><main>{% block %}{% endblock %}</main></body>
</html>
```

In `index.liquid`, loop over the current page of posts. The homepage, tag and author archives share this template. Set `"config": {"posts_per_page": 5}` in `package.json` to choose the page size. Five is the default. The archive count and page boundaries reflect the requested tag or author. A request past the last page returns 404.

```liquid
{% layout 'default' %}
<h1>Journal</h1>
{% for item in posts %}
  {% render 'card', post: item %}
{% else %}
  <p>No posts yet.</p>
{% endfor %}
<p>Page {{ pagination.page }} of {{ pagination.pages }} · {{ pagination.total }} posts</p>
```

`pagination.limit` gives the page size. `pagination.prev` and `pagination.next` give the adjacent page numbers and render blank at the corresponding boundary. Existing index templates that declare `{% get posts, limit: 5 %}` before the loop use that explicit limit as their archive page size. A literal tag query instead shows a separate fixed list on every valid page. Its results leave the route's pagination unchanged.

In `post.liquid`, ask for the newest four other posts tagged with the current article's primary tag. A matching tag can appear anywhere on another post. Omit the `tag` argument to get Source's default selection.

```liquid
{% layout 'default' %}
<h1>{{ post.title }}</h1>
<p>{{ post.excerpt }}</p>
{% get posts, exclude: post.id, tag: post.primary_tag.slug, limit: 4 %}
{% for item in posts %}
  {% render 'card', post: item %}
{% else %}
  <p>No related posts.</p>
{% endfor %}
```

Save the card in `partials/card.liquid`. Each render has its own scope.

```liquid
<article>
  <h2><a href="{{ post.url }}">{{ post.title }}</a></h2>
  <p>{{ post.author }}</p>
  <p>{{ post.excerpt }}</p>
</article>
```

A view can declare one posts query. Keep the arguments in the order shown. The required integer limit is 1–12. Both filters are optional. A literal slug such as `tag: 'harbor'` also works on the index. Current-post filters require a detail view. Without a public tag in first position, a primary-tag query returns no cards.

In `index.liquid`, use `{% get posts, tag: 'harbor', limit: 2, page: 2 %}` to show the third and fourth matching articles. This [second page](../migration/remediation/G05i-second-page.md) leaves the surrounding archive on its current page. Omit `page` for the first results. Only the literal value `2` after the limit on an index query with a literal tag is supported.

Use literal file names starting with a lowercase letter and containing up to 64 lowercase letters, digits, underscores or hyphens. Give each layout and partial a distinct name within the ZIP. A layout has one unnamed block. Partials can output values and cannot load other files. A render can pass `post: item`, `post: post` or `site: site`. The available values are `site.title` and the post or item's `title`, `slug`, `url`, `author`, `access`, `excerpt` and `html`. The renderer escapes all values, including HTML. It supports up to three filters from `upcase`, `downcase`, `capitalize` and `strip`. Readers without access receive the title and other public details with an empty body and excerpt.

Keep the multipart upload and total expanded files within 512 KiB, each file within 128 KiB and the ZIP within 32 entries. The [validator](../apps/worker/src/themes/liquid.ts) bounds loop expansion and rejects unrecognized tags and outputs, even in unused files. The [paired examples](../packages/parity/related-helpers.ts) and [browser checks](../packages/parity/README.md#compare-related-posts-and-uploaded-layouts) exercise activation, reader access and switching back to Source.

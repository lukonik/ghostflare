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

`pnpm build` creates the Worker and its static assets in `apps/worker/dist`. `pnpm test` runs the [local D1 tests](../packages/database/README.md), builds the Worker, starts a local preview on an available port, verifies that `/` returns the rendered HTML, and shuts down the preview.

Use the [staff comparison](../packages/parity/README.md#compare-owner-sessions) for a fresh, fully configured Admin on every run. For manual testing, apply `pnpm --filter @ghostflare/worker exec wrangler d1 migrations apply DB --local` only on a disposable local publication. In the ignored `apps/worker/.dev.vars`, set `ADMIN_ORIGIN` to `http://127.0.0.1:3000` and `BETTER_AUTH_SECRET` to a fresh random 32-byte secret. Open `/ghost/` on that origin with `pnpm dev`. Use a fictitious owner. Returning on a new device requires a loopback mail sink configured as `STAFF_MAIL_URL`. The automated scenario supplies one. Admin fails closed without the origin and secret.

For [staff invitations and role changes](../packages/parity/README.md#compare-editorial-roles), use the disposable fixtures or apply the local migrations through `0006_staff_invites.sql` before signing in. As the owner, open **Staff** and choose **Invite people**. The same loopback mailbox receives invitation links. Keep those links private. Use a separate browser context for the invitee. The Admin API checks current roles on each request. Reopening an editor refreshes the available controls.

Apply [0007_publication_settings.sql](../packages/database/migrations/0007_publication_settings.sql) as well before using a configured publication with this build. The migration preserves the existing title. As Owner or Administrator, open **Settings** to change the title and description. Choose **Navigation → Customize** to edit primary and secondary links. Drag a handle or press Space, use the arrow keys and press Space again. Save, reload and check both the header and footer on Source. The [settings comparisons](../packages/parity/README.md#compare-publication-settings-and-navigation) use fresh local databases with all migrations applied.

Apply [0008_pages.sql](../packages/database/migrations/0008_pages.sql) before running this build against existing local data. Existing entries keep their post URLs. As Owner, open **Pages → New page**, add text and an image, save and reopen the draft. Use **Preview** before publishing. The published page has its own address and stays out of Posts, the home feed and `/rss/`. Reopen it from Pages to unpublish. The [standalone page checks](../packages/parity/README.md#compare-standalone-pages) use disposable publications.

Apply [0009_tags.sql](../packages/database/migrations/0009_tags.sql) after the page migration. As Owner, create a tag in **Tags → New tag** or enter one in **Post settings → Tags**. Drag a tag or focus it and press Alt with an arrow key to reorder it. A public tag in the first position links to its archive on Source. Names starting with `#` create internal tags. Readers can query them with a Content API key, so keep sensitive information out of tag names. See the [tag comparisons](../packages/parity/README.md#compare-post-tags).

Apply [0010_authors.sql](../packages/database/migrations/0010_authors.sql) after tags. Each existing post and page needs a matching staff record for its first author. If a record is missing, restore it and retry the migration. In **Staff**, edit your profile and social links. As Owner, open **Post settings → Authors** and add a second writer. Drag a name or focus it and press Alt with an arrow key to change the order. Save, publish and follow each byline link to the writer’s archive. See the [author comparisons](../packages/parity/README.md#compare-authors-and-bylines).

To [check archive pagination](../packages/parity/README.md#compare-source-archives), publish more than 12 posts with a common public tag and author. Follow the tag or byline on an article and scroll to the footer. Source loads older cards without changing the address. To open just the second page, append `page/2/` to the archive URL. A standalone page can make its tag or author visible but never fills a card slot.

Apply [0011_scheduling.sql](../packages/database/migrations/0011_scheduling.sql) after authors, as one migration before running this version of the Worker. The migration rebuilds the post table and restores bylines, tags and pending email records. Use the local Wrangler migration command above on a disposable publication. Keep an Owner on the publication.

Open a draft and choose **Publish → Right now → Schedule for later**. Pick the publication date and time in UTC, continue to final review and confirm. A scheduled post or page stays private at its public address. **Copy link** shares the preview, so give it only to intended reviewers. Reopen the item to **Update** its content or choose **Unschedule** to return to draft. To change the date in Admin, unschedule and schedule again. The [one-minute Cron Trigger](../apps/worker/wrangler.jsonc) checks for all due items. Use the [controlled scheduling comparisons](../packages/parity/README.md#compare-scheduled-publication) to deliver local ticks.

Use the [rich card comparisons](../packages/parity/README.md#compare-rich-editor-cards) to reopen an Admin draft with a code block, divider, button and callout. Edit and save the cards, reopen the draft and publish it to inspect Source. Use the default card audience. Other card types and restricted card audiences can prevent saving. [G03](../migration/gaps.md#g03) lists the limits.

Apply [0012_feature_images.sql](../packages/database/migrations/0012_feature_images.sql) in one batch after scheduling. The [Worker configuration](../apps/worker/wrangler.jsonc) uses the `MEDIA` R2 bucket for originals and variants and the `IMAGES` binding for transformations. The local [responsive image checks](../packages/parity/README.md#compare-responsive-images) need no Cloudflare account. Publish a wide PNG in a Koenig image card and open the article in fresh desktop and mobile browser contexts. Inspect the selected image under Network.

For a post or page cover, pass the local upload URL as `feature_image` and the description as `feature_image_alt` through the Admin API. Send `null` to clear each field. The editor does not yet have a cover picker. A cover is public metadata even for a members-only post. A known media URL, including the original with the `_o` suffix, remains public after withdrawal.

To try [file, audio and video cards](../packages/parity/README.md#compare-file-audio-and-video-cards), type `/file`, `/audio` or `/video` on a blank line. Select the card and choose a text file, playable WAV or MP4. Wait for the video thumbnail before saving. Reopen the draft and publish it, then download the file or play the recording in a fresh browser. Retry a failed upload on the same card. These uploads use the existing `MEDIA` bucket with no new migration. Keep the whole multipart request under 10 MiB. Anyone with the asset URL can retrieve it, including after you restrict the post or remove the card.

For an unconfigured Worker, run `pnpm dev` and open `http://127.0.0.1:3000/`. The page should display **Ghostflare Worker is running**. To serve the production build locally, run `pnpm build` followed by `pnpm preview` and open `http://127.0.0.1:4173/`. Press Ctrl+C to stop either server.

The port's workspace discovers packages under `apps/` and `packages/`. The Ghost checkout under `upstream/ghost` uses its own toolchain. Building, checking, and serving the Worker requires no Ghost checkout, database, or Cloudflare account.

Vite regenerates `apps/worker/src/routeTree.gen.ts` when starting development or building. Commit route-tree changes when adding or changing file routes so a fresh checkout can type-check immediately. See the [TanStack Router FAQ](https://tanstack.com/router/latest/docs/faq#should-i-commit-my-routetreegents-file-into-git).

# Applying the porting rulebook

These are design exercises for [#5](https://github.com/lukonik/ghostflare/issues/5). The [classifications](rulebook.md#classify-the-module) describe proposed changes. None of the features has been ported.

Paths start at [Ghost v6.85.0](../docs/reference.md). Use the [isolated publishing fixture](inventory/publish.md#replay) with SQLite, Source 1.7.7, a synthetic owner and a separate anonymous browser. Admin paths below start at `/ghost/api/admin/`. **Observed** means checked on that Ghost publication. **To verify** describes further checks drawn from source and tests. Run each comparison on Ghost first, then on the Worker with equivalent data.

The [replay script](../reference/trace-publish.mjs) covers setup through the post-restart read and removes the fixture on exit. We used temporary extra assertions. To repeat them, inspect the session response at login. After restart, check `users/me/`, try the stale edit, restrict the updated post and repeat both anonymous reads. Finish with logout and the missing-password case before teardown. Send the Admin origin with staff requests and keep the original staff cookies in that context.

## Publish a draft to the web

**Decision.** Port the status and permission branches of `ghost/core/server/models/post.js` (`permissible`, publication time and `publishedForPublic`) into Ghostflare's editorial and public read policies. Replace Knex persistence behind `editPost` in `ghost/core/server/services/posts/posts-service.js` with a [Drizzle repository on D1](../docs/adr/0006-start-with-drizzle-and-d1.md). Keep the editor on the [same Admin API](../docs/adr/0013-use-the-admin-api-for-editorial-work.md) as clients. Follow [the traced call chain](inventory/publish.md#how-the-action-reaches-the-reader) for autosave, permissions, commit and invalidation.

**Observed.** Use these results for the Playwright owner workflow and Vitest HTTP comparisons.

1. Save **Harbor notes** with one Koenig paragraph. Expect a draft (201). Without a session the Admin post returns 403. Read `/harbor-notes/` anonymously and `/ghost/api/content/posts/slug/harbor-notes/` with the publication's public key. Both return 404.
2. Publish immediately without a newsletter. Inspect the PUT to `posts/{id}/` carrying `posts[0].status = published` and the latest `updated_at`. Expect 200, the same ID, a publication time, `X-Cache-Invalidate: /*` and confirmation in Admin. Reread with `?formats=lexical&include=email,newsletter`. The Lexical document still contains the paragraph and `email` is null.
3. Repeat the public reads. Both return 200. Compare title, complete paragraph HTML and canonical URL. The Content API omits Lexical. Check the same publication instant and each UTC representation (Admin `Z`, Content `+00:00`). After a restart, reread the same ID, HTML and publication time via the API.
4. Save a new title using the current timestamp. Ensure the timestamp advances. Submit a different title using the old timestamp. Expect 409 with `errors[0].code = UPDATE_COLLISION` and the newer title on a fresh Admin read. This translates the database assertion in `ghost/test/e2e-api/admin/posts.test.ts` into an HTTP check.

**To verify.** As in `e2e/tests/admin/posts/publishing.test.ts`, create a draft through an authorized Admin client with the contributor in `authors`. Open it in a separate contributor session. Expect Save and Preview without Publish. Try a publish PUT with the latest timestamp. Check the denial and confirm the draft stays private on reread ([G02](gaps.md#g02)).

Race two edits and, separately, fail a related email insert on a newsletter publish. A lost update or partial publication blocks [G01](gaps.md#g01). The invalidation header alone cannot prove freshness on another instance ([G06](gaps.md#g06)).

## Sign in as staff

**Decision.** Under `ghost/core/server/`, port the decisions in `api/endpoints/session.ts` and `auth/session/middleware.ts` to the compatibility routes. Replace legacy credential and session storage with the [staff Better Auth instance](../docs/adr/0010-use-better-auth-for-staff-and-members.md). Keep verification bound to the user and origin as in `auth/session/session-service.ts`. A verified session identifies a staff member. Ghostflare still checks authorization for each action.

**Observed.** From the Admin origin, the first owner login after setup posts `username` and `password` to `session/`. It returns 201, `text/plain` with the body `Created` and a `ghost-admin-api-session` cookie. Inspect raw text even though `ghost/test/e2e-api/admin/session.test.js` uses `expectEmptyBody()`. Its header snapshot records seven bytes. With the session, `GET users/me/` returns 200. After `DELETE session/` (204, empty), the same read returns 403. In a fresh context, omitting the password returns 401 with `UnauthorizedError` and the read still returns 403.

**To verify.** Use the same test's staff verification cases, controlled mail and a returning user on a new device. SQLite forces the legacy engine (`ghost/core/shared/config/schema.ts`). The first login skips verification there. Do not generalize it to returning users.

- Enable `security:staffDeviceVerification` with `require_email_mfa` off. Expect 403, `Needs2FAError`, `2FA_NEW_DEVICE_DETECTED`, a pending cookie and one email. Deny protected reads until verification. The mandatory email MFA branch uses `2FA_TOKEN_REQUIRED`.
- Send the captured code as `token` to `PUT session/verify/` in the pending context. Expect 200 and a successful staff read. In separate trials compare wrong origin (400), replay in a fresh challenged session (401) and overlapping submissions (one 200, one 401). Check resend and rate limits.
- Compare raw HTTP responses, cookie scope and rotation in Vitest. Use Playwright to check the challenge and logout. Attempt the same draft write as a same-email member alone and as verified staff. Only authorized staff may write. A pending cookie granting access or a member logout ending the staff session blocks [G02](gaps.md#g02).

## Render the content helper

**Decision.** Adapt `ghost/core/frontend/helpers/content.js` by retaining its branch and truncation code while changing argument handling, safe HTML output and partial lookup for LiquidJS. Rewriting those branches would be a port. Replace the Handlebars compiler in `ghost/core/frontend/services/theme-engine/engine.js` and disk theme access with [LiquidJS and R2](../docs/adr/0009-render-themes-with-liquidjs.md). The [format exception](gaps.md#x01) covers template authors. Reader access and layout still have to match.

**Where access is decided.** `ghost/core/frontend/services/data/entry-lookup.js` supplies the member context. Under `ghost/core/server/`, `services/members/content-gating.js` checks access and `api/endpoints/utils/serializers/output/utils/post-gating.js` filters the body and derived text before rendering. The default `ghost/core/frontend/helpers/tpl/content-cta.hbs` prints the HTML it receives. Never give a denied viewer's template the full body. An omitted `access` field cannot establish entitlement.

**Observed.** Bundled Source calls `{{content}}` at `post.hbs:55`. PUT the current `updated_at` and `visibility: members` on the published post without a paywall card. Anonymous requests to the same URLs still return 200. Source includes `gh-post-upgrade-cta`. The key-only Content API returns `access: false` and empty HTML. Neither raw response contains the protected paragraph.

**To verify.** Translate `ghost/test/unit/frontend/helpers/content.test.ts` into small paired theme fixtures alongside the Source comparison.

- With access, preserve HTML without double escaping. Null HTML and a zero-word limit each yield empty output. For `<p>Hello <strong>World! Again</strong></p>`, two words retain `World!` inside the strong element. Eight characters retain only `Wo` there. Both results must close both tags.
- Put distinct paragraphs around a Lexical paywall card (`koenig/kg-lexical-html-renderer/test/cards.test.ts`). For denied readers the helper selects the call to action before truncation, even with zero words. Expect only the lead paragraph and the prompt to subscribe or sign in. With a free member session and no truncation expect both paragraphs and no prompt. Check a theme override of `content-cta` and the upgrade link for a signed-in reader below the required tier.
- Alternate readers in both orders, cold and warm. Use Vitest to inspect raw HTML, metadata and JSON for the protected text. A key alone remains anonymous. Use Playwright to compare visible content and links at matching desktop and mobile sizes. Escaped markup, stale partials and a leak in hidden text are failures ([G05](gaps.md#g05), [G06](gaps.md#g06)).

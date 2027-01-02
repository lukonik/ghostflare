import { createRequire } from "node:module";
import { isDeepStrictEqual } from "node:util";
import { request, type APIRequestContext } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { adminIntegration } from "../admin-client-helpers";
import { inviteEditor, readerEmail, readerName, signInReader } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication } from "../member-helpers";

const token: (credential: string, audience: string) => string = createRequire(import.meta.url)(
  "@tryghost/admin-api/lib/token",
);
const mode = import.meta.env.MODE;
const detailFields = [
  "canonical_url",
  "codeinjection_foot",
  "codeinjection_head",
  "comment_id",
  "created_at",
  "custom_excerpt",
  "custom_template",
  "email_only",
  "email_segment",
  "email_subject",
  "excerpt",
  "feature_image",
  "feature_image_alt",
  "feature_image_caption",
  "featured",
  "frontmatter",
  "id",
  "lexical",
  "meta_description",
  "meta_title",
  "og_description",
  "og_image",
  "og_title",
  "post_revisions",
  "published_at",
  "reading_time",
  "slug",
  "status",
  "title",
  "twitter_description",
  "twitter_image",
  "twitter_title",
  "updated_at",
  "url",
  "uuid",
  "visibility",
];
const cache =
  "no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0";
const revisionFields = [
  "id",
  "post_id",
  "lexical",
  "created_at_ts",
  "created_at",
  "title",
  "post_status",
  "reason",
  "feature_image",
  "feature_image_alt",
  "feature_image_caption",
  "custom_excerpt",
];
const authorFields = [
  "accessibility",
  "bio",
  "bluesky",
  "comment_notifications",
  "cover_image",
  "created_at",
  "donation_notifications",
  "email",
  "facebook",
  "free_member_signup_notification",
  "gift_subscription_notifications",
  "id",
  "instagram",
  "last_seen",
  "linkedin",
  "location",
  "mastodon",
  "mention_notifications",
  "meta_description",
  "meta_title",
  "milestone_notifications",
  "name",
  "paid_subscription_canceled_notification",
  "paid_subscription_started_notification",
  "profile_image",
  "recommendation_notifications",
  "slug",
  "status",
  "threads",
  "tiktok",
  "tour",
  "twitter",
  "updated_at",
  "website",
  "youtube",
];

test("Only authorized Admin readers see the requested draft revisions", async () => {
  await withMemberPublication(
    async ({ page, openViewer, origin, password, mailUrl, owner }) => {
      const staff = page.request;
      const { adminKey } = await adminIntegration(page, origin, password, "Draft archive");
      const writer = await openViewer();
      await inviteEditor(staff, writer, origin, mailUrl);
      const editor = writer.request;
      const member = await openViewer();
      await signInReader(member, page, mailUrl, readerEmail, readerName, 1);
      const guest = await openViewer();
      const current = { title: fixture.title, lexical: content(fixture.body).lexical };
      const route = admin + "posts/";
      async function create(client: APIRequestContext, input: { title: string; lexical: string }) {
        const response = await client.post(route + "?formats=lexical", {
          data: { posts: [input] },
        });
        expect(response.status()).toBe(201);
        const [post] = (await response.json()).posts;
        expect(post.status).toBe("draft");
        expect(post.title === input.title && post.lexical === input.lexical).toBe(true);
        expect(Object.hasOwn(post, "post_revisions")).toBe(false);
        return post;
      }
      const draft = await create(staff, current);
      // The second post has a different writer and crosses the combined Lexical/HTML
      // compression threshold. Both reads must return just their own original body.
      const big = { title: "Second draft", lexical: content("Shore ".repeat(180_000)).lexical };
      const other = await create(editor, big);
      const path = route + draft.id + "/?formats=lexical";
      async function profile(client: APIRequestContext) {
        const result = await client.get(admin + "users/me/");
        expect(result.status()).toBe(200);
        const { url: _url, ...person } = (await result.json()).users[0];
        return person;
      }
      // The author is a current staff projection, even for an older snapshot.
      const writerId = (await profile(editor)).id;
      const change = await staff.put(admin + "users/" + writerId + "/?include=roles", {
        data: { users: [{ comment_notifications: false }] },
      });
      expect(change.status()).toBe(200);
      expect((await profile(editor)).comment_notifications).toBe(false);
      const prefix = "?formats=lexical&include=post_revisions.author";
      const second = await staff.get(route + other.id + "/" + prefix);
      expect(second.status()).toBe(200);
      const rows = (await second.json()).posts[0].post_revisions;
      expect(rows?.length, "Large draft history").toBe(1);
      expect(rows[0].post_id === other.id && rows[0].lexical === big.lexical).toBe(true);
      expect(rows[0].author?.id === writerId).toBe(true);
      expect(rows[0].author?.comment_notifications).toBe(false);
      let snapshot: string | undefined;
      async function inspect(client: APIRequestContext, label: string, denied = false) {
        for (const include of [
          "",
          "post_revisions",
          "post_revisions.author",
          "post_revisions,post_revisions.author",
        ]) {
          const response = await client.get(path + (include ? "&include=" + include : ""), {
            maxRedirects: 0,
          });
          expect(response.headers()["cache-control"], label).toBe(cache);
          expect(response.headers()["content-type"], label).toContain("application/json");
          const data = await response.json();
          if (denied) {
            const observed = { status: response.status(), error: data.errors?.[0]?.type };
            if (
              mode === "changed-denial" &&
              label === "Member" &&
              include === "post_revisions.author"
            )
              observed.status = 200;
            expect(observed, label + " draft refusal").toEqual({
              status: 403,
              error: "NoPermissionError",
            });
            expect(Object.keys(data)).toEqual(["errors"]);
            for (const value of [draft.id, current.title, fixture.body, owner.id, fixture.email])
              expect(JSON.stringify(data).includes(value)).toBe(false);
            continue;
          }
          expect(response.status(), label).toBe(200);
          const [post] = data.posts;
          expect(
            post.id === draft.id &&
              post.updated_at === draft.updated_at &&
              post.lexical === current.lexical,
          ).toBe(true);
          expect(Object.hasOwn(post, "post_revisions"), label).toBe(!!include);
          if (!include) continue;
          expect(Object.keys(post).sort(), label).toEqual(detailFields);
          expect(post.post_revisions.length).toBe(1);
          const [row] = post.post_revisions;
          const nested = include.includes("post_revisions.author");
          expect(Object.keys(row).sort()).toEqual(
            (nested ? [...revisionFields, "author"] : [...revisionFields]).sort(),
          );
          expect(row.id).toMatch(/^[a-f0-9]{24}$/);
          snapshot ??= row.id;
          expect(row.id === snapshot && row.post_id === draft.id).toBe(true);
          expect(row.title === current.title && row.lexical === current.lexical).toBe(true);
          expect(row.reason).toBe("initial_revision");
          expect(row.post_status).toBe("draft");
          for (const field of [
            "custom_excerpt",
            "feature_image",
            "feature_image_alt",
            "feature_image_caption",
          ])
            expect(row[field] === null, field).toBe(true);
          expect(Number.isSafeInteger(row.created_at_ts)).toBe(true);
          expect(row.created_at).toBe(
            new Date(Math.floor(row.created_at_ts / 1000) * 1000).toISOString(),
          );
          expect(Math.abs(row.created_at_ts - Date.parse(draft.updated_at))).toBeLessThan(5000);
          if (nested) {
            expect(Object.keys(row.author).sort(), label).toEqual(authorFields);
            expect(row.author.id === owner.id && row.author.email === fixture.email, label).toBe(
              true,
            );
            expect(
              isDeepStrictEqual(row.author, await profile(staff)),
              "Revision author matches the private staff profile without url",
            ).toBe(true);
          }
        }
      }
      async function signed(key: string, label: string) {
        const client = await request.newContext({
          baseURL: origin,
          extraHTTPHeaders: { Authorization: "Ghost " + token(key, "/admin/") },
        });
        try {
          if (label === "Integration")
            expect((await client.get(admin + "integrations/", { maxRedirects: 0 })).status()).toBe(
              403,
            );
          await inspect(client, label);
        } finally {
          await client.dispose();
        }
      }
      await inspect(staff, "Owner");
      await inspect(guest.request, "Guest", true);
      await inspect(member.request, "Member", true);
      await signed(adminKey, "Integration");
      const personal = (await (await staff.get(admin + "users/me/token/")).json()).apiKey;
      expect(personal.user_id === owner.id).toBe(true);
      await signed(personal.id + ":" + personal.secret, "Owner key");
      const me = async () =>
        (await (await editor.get(admin + "users/me/?include=roles")).json()).users[0];
      const { id } = await me();
      const { apiKey } = await (await editor.get(admin + "users/me/token/")).json();
      expect(apiKey.user_id === id).toBe(true);
      const { roles } = await (await staff.get(admin + "roles/")).json();
      for (const role of ["Editor", "Super Editor", "Administrator", "Author", "Contributor"]) {
        if (role !== "Editor") {
          const match = roles.find((r: { name: string }) => r.name === role);
          const updated = await staff.put(admin + "users/" + id + "/", {
            data: { users: [{ roles: [match.id] }] },
          });
          expect(updated.status()).toBe(200);
        }
        expect((await me()).roles).toMatchObject([{ name: role }]);
        await inspect(editor, role);
        await signed(apiKey.id + ":" + apiKey.secret, role + " key");
      }
      const publicRead = await guest.request.get("/" + draft.slug + "/", { maxRedirects: 0 });
      expect(publicRead.status()).toBe(404);
      const html = await publicRead.text();
      for (const value of [current.title, fixture.body, snapshot, fixture.email])
        expect(html.includes(value!)).toBe(false);
    },
    { port: 28178 },
  );
});

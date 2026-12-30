import type { APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { inviteAuthor, writerEmail } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";

async function profile(response: APIResponse) {
  expect(response.status()).toBe(200);
  const [user] = (await response.json()).users;
  return { id: user.id, slug: user.slug, website: user.website };
}

test("An Author saves a website with or without a scheme and port on a published byline", async () => {
  await withMemberPublication(
    async ({ page, password, origin, mailUrl, openViewer, read }) => {
      const manager = page.request;
      expect(
        (
          await manager.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      await singlePostFixture(manager, origin);
      const author = await openViewer();
      const writer = author.request;
      const { id, slug, website } = await inviteAuthor(page, author, mailUrl, origin);
      const owner = await profile(await manager.get(admin + "users/me/"));
      expect(owner.id).not.toBe(id);
      const post = await manager.post(admin + "posts/", {
        data: { posts: [{ title: "Harbor dispatch", status: "published", authors: [{ id }] }] },
      });
      expect(post.status()).toBe(201);
      expect((await post.json()).posts[0].authors).toMatchObject([{ id, slug }]);
      const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key, "Expected a publication key");
      const path =
        "/ghost/api/content/authors/slug/" + slug + "/?fields=id,slug,website&key=" + key;
      const second = "harbor-news.example.test:8443";
      const secondUrl = "http://" + second;
      const newsUrl = secondUrl + "/news";
      const published = async (expected: string) => {
        for (const warm of [false, true]) {
          const response = await read(path);
          expect(response.status).toBe(200);
          if (worker && warm) expect(response.headers.get("x-ghostflare-cache")).toBe("HIT");
          const raw = await response.text();
          for (const secret of [
            writerEmail,
            fixture.email,
            '"email"',
            '"roles"',
            '"last_seen"',
            '"accessibility"',
          ]) {
            expect(raw.includes(secret), "Private staff data").toBe(false);
          }
          const { authors } = JSON.parse(raw);
          expect(authors).toHaveLength(1);
          const observed = { ...authors[0] };
          if (import.meta.env.MODE === "changed-published" && warm && expected === newsUrl) {
            observed.website = "https://stale.example.test/";
          }
          expect
            .soft(observed, warm ? "Warm published Author website" : "Published Author website")
            .toEqual({ id, slug, website: expected });
        }
      };
      const user = admin + "users/" + id + "/";
      const verify = async (expected: string) => {
        expect.soft(await profile(await writer.get(user)), "Saved Author website").toEqual({
          id,
          slug,
          website: expected,
        });
        expect(await profile(await manager.get(admin + "users/me/"))).toEqual(owner);
        await published(expected);
      };

      await verify(website);
      const host = "avery.example.test";
      const port = host + ":8080/about";
      const explicit = "http://" + port;
      const secure = "https://" + port;
      for (const [input, expected] of [
        [host + "/about", "http://" + host + "/about"],
        [port, explicit],
        [explicit, explicit],
        [second, secondUrl],
        ["https://" + second, "https://" + second],
        [second + "/news", newsUrl],
        [secondUrl, secondUrl],
        [secure, secure],
      ] as const) {
        const response = await writer.put(user, { data: { users: [{ id, website: input }] } });
        expect.soft(response.status(), input).toBe(200);
        if (response.status() === 200) {
          const saved = await profile(response);
          const observed = { ...saved };
          if (import.meta.env.MODE === "changed-update" && input === port)
            observed.website = website;
          expect.soft(observed, "Admin update website").toEqual({ id, slug, website: expected });
        } else {
          const [error] = (await response.json()).errors;
          expect({ type: error.type, context: error.context }).toEqual({
            type: "ValidationError",
            context: "Validation (isEmptyOrURL) failed for website users.website",
          });
        }
        await verify(expected);
      }
      const invalid = await writer.put(user, { data: { users: [{ id, website: "bad url" }] } });
      expect(invalid.status()).toBe(422);
      expect((await invalid.json()).errors[0].type).toBe("ValidationError");
      await verify(secure);
      const forbidden = await writer.put(admin + "users/" + owner.id + "/", {
        data: { users: [{ website: "https://forbidden.example.test/" }] },
      });
      expect(forbidden.status()).toBe(403);
      await verify(secure);
    },
    { port: 28171, secondReader: true },
  );
});

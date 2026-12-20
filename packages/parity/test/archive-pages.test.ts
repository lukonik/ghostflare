import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, followLink, requestLink, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";
import { archive, themeApi } from "../theme-helpers";

const archives = ["/tag/crossings/", "/author/test/"];
const posts = admin + "posts/";
const body = (post: object) => ({ data: { posts: [post] } });
const paragraph = "An extra sailing leaves after sunset.";

test("Archive page boundaries survive edits, restricted access and withdrawal", async () => {
  await withMemberPublication(
    async ({ origin, page, password, read, openViewer, mailUrl }) => {
      const staff = page.request;
      const login = await staff.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(login.status()).toBe(201);
      await singlePostFixture(staff, origin);
      const pageOnly = await staff.post(admin + "pages/", {
        data: { pages: [{ title: "Page alone", tags: ["Islands"], status: "published" }] },
      });
      expect(pageOnly.status()).toBe(201);
      const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key);
      const tag = await read(
        "/ghost/api/content/tags/slug/islands/?include=count.posts&key=" + key,
      );
      expect(tag.status).toBe(200);
      expect(JSON.parse(await tag.text()).tags[0].count.posts).toBe(0);
      // A page makes its taxonomies public without adding a feed card.
      for (const path of ["/tag/islands/", "/author/test/"]) {
        const html = await checkPage(path);
        expect(html).toMatch(/<div class="gh-feed">\s*<\/div>/);
        expect(html).not.toMatch(/Page alone|<link rel="(next|prev)"/);
        await checkPage(path + "page/2/", 404);
      }

      async function publish(day: number, title: string) {
        const result = await staff.post(
          posts,
          body({
            title,
            status: "published",
            tags: ["Harbor", "Crossings"],
            published_at: new Date(Date.UTC(2024, 0, day)).toISOString(),
            lexical: content(day === 1 ? paragraph : title + " is open.").lexical,
          }),
        );
        expect(result.status()).toBe(201);
        return (await result.json()).posts[0] as { id: string; title: string; updated_at: string };
      }
      async function checkPage(path: string, status = 200, warm = false) {
        const result = await read(path);
        expect(result.status, path).toBe(status);
        if (worker && warm) expect(result.headers.get("x-ghostflare-cache"), path).toBe("HIT");
        return result.text();
      }
      async function onePage() {
        for (const path of archives) {
          for (const warm of [false, true]) {
            const html = await checkPage(path, 200, warm);
            expect(html.match(/class="gh-card-title-link"/g)).toHaveLength(12);
            expect(html).not.toMatch(/<link rel="(next|prev)"/);
          }
          await checkPage(path + "page/2/", 404);
        }
      }

      for (let day = 2; day <= 12; day++) await publish(day, "Route " + day);
      const first = await publish(1, "Eastbound");
      await onePage();
      const other = await publish(1, "Westbound");
      // Ghost's Content API tied-date regression puts the second-created
      // post first. Editing the first one must leave it on the second page.
      expect(other.id > first.id, "Newer post gets the higher ID").toBe(true);
      const path = posts + first.id + "/";
      let updated = first.updated_at;
      async function edit(changes: object) {
        const response = await staff.put(path, body({ updated_at: updated, ...changes }));
        expect(response.status()).toBe(200);
        updated = (await response.json()).posts[0].updated_at;
      }

      const member = await openViewer();
      await member.goto("/");
      await requestLink(member, "signup");
      await followLink(member, mailUrl, "signup", 1);
      await edit({ title: "Late sailing" });
      for (const root of archives) {
        const query = "?from=/News/";
        for (const [from, to] of [
          ["page/1", "page/1/"],
          ["page/01/", ""],
          ["page/2", "page/2/"],
          ["PAGE/2/", "page/2/"],
        ]) {
          const response = await read(root + from + query);
          expect(response.status).toBe(301);
          expect(response.headers.get("location")).toBe(root + to + query);
        }
        for (const n of ["0", "-3", "abc", "999999999999999999999999"])
          await checkPage(root + "page/" + n + "/", 404);
        const padded = root + "page/02/";
        const alias = await checkPage(padded + query);
        expect(alias).toContain('<link rel="canonical" href="' + origin + padded + '"');
        expect(alias).toContain('<link rel="prev" href="' + origin + root + '"');
        expect(alias).toContain(fixture.site + " (Page 2)</title>");
        expect(alias).toContain("Late sailing");
        for (const warm of [false, true]) {
          const html = await checkPage(root, 200, warm);
          expect(html.includes(other.title)).toBe(true);
          expect(html.includes("Late sailing")).toBe(false);
          const second = await checkPage(root + "page/2/", 200, warm);
          expect(second.includes("Late sailing") && second.includes(paragraph)).toBe(true);
          expect(second.includes(other.title)).toBe(false);
        }
      }

      await edit({ visibility: "members" });
      const guest = await openViewer();
      for (const [i, root] of archives.entries()) {
        const second = root + "page/2/";
        const order = i === 0 ? [true, false, true, false] : [false, true, false, true];
        let warm = false;
        for (const signedIn of order) {
          if (signedIn) {
            const result = await member.request.get(second);
            expect(result.status()).toBe(200);
            if (worker) expect(result.headers()["x-ghostflare-cache"]).toBe("BYPASS");
            expect((await result.text()).includes(paragraph)).toBe(true);
          } else {
            const raw = await checkPage(second, 200, warm);
            expect(raw.includes("Late sailing")).toBe(true);
            expect(raw.includes(paragraph)).toBe(false);
            warm = true;
          }
        }
        for (const viewer of [guest, member]) {
          await viewer.goto(root);
          await viewer.locator(".gh-footer").scrollIntoViewIfNeeded();
          const card = viewer.locator(".gh-feed > .gh-card").nth(12);
          await card.getByRole("link", { name: "Late sailing" }).waitFor();
          expect((await card.innerText()).includes(paragraph)).toBe(viewer === member);
          expect(await viewer.locator('link[rel="next"]').count()).toBe(0);
        }
      }
      const root = archives[0];
      const scrollAfterChange = async (status: number) => {
        const [response] = await Promise.all([
          guest.waitForResponse(origin + root + "page/2/"),
          guest.locator(".gh-footer").scrollIntoViewIfNeeded(),
        ]);
        expect(response.status()).toBe(status);
        await guest.locator('link[rel="next"]').waitFor({ state: "detached" });
        expect(await guest.locator(".gh-feed > .gh-card").count()).toBe(12);
        return response;
      };
      if (worker) {
        // An administrator can switch to a sandboxed template between requests.
        // Its markup must stay outside the previously loaded Source document.
        await guest.goto(root);
        const { upload, activate } = themeApi(page);
        const file = archive("coast", "Coast", true, {
          "index.liquid": '<div class="gh-feed"><article class="gh-card">Coast</article></div>',
        });
        expect((await upload(file)).status()).toBe(200);
        await activate("coast");
        const response = await scrollAfterChange(200);
        expect(response.headers()["content-security-policy"]).toContain("sandbox");
        expect(await (await guest.request.get(root + "page/2/")).text()).toContain("Coast");
        await activate("source");
      }
      await guest.goto(root);
      await edit({ status: "draft" });
      await scrollAfterChange(404);
      await onePage();
    },
    { port: 2470, secondReader: true },
  );
});

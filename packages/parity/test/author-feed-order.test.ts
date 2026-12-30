import type { Page } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { inviteAuthor } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication } from "../member-helpers";
import { singlePostFixture } from "../publication";

async function inspectFeed(page: Page, xml: string) {
  return page.evaluate((source) => {
    const feed = new DOMParser().parseFromString(source, "application/xml");
    const channel = feed.querySelector("rss > channel");
    if (!channel || feed.querySelector("parsererror")) throw new Error("Invalid author RSS");
    const self = channel.getElementsByTagNameNS("http://www.w3.org/2005/Atom", "link");
    return {
      title: channel.querySelector(":scope > title")?.textContent,
      self: Array.from(self, (link) => ({
        rel: link.getAttribute("rel"),
        href: link.getAttribute("href"),
      })),
      items: Array.from(channel.querySelectorAll(":scope > item"), (item) => ({
        guid: item.querySelector("guid")?.textContent,
        link: item.querySelector("link")?.textContent,
        creators: Array.from(
          item.getElementsByTagNameNS("http://purl.org/dc/elements/1.1/", "creator"),
          (creator) => creator.textContent,
        ),
      })),
    };
  }, xml);
}

test("Both warm author feeds follow the first writer after an Owner reverses the byline", async () => {
  await withMemberPublication(
    async ({ origin, page, owner, password, openViewer, mailUrl, read }) => {
      const staff = page.request;
      const login = await staff.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(login.status()).toBe(201);
      await singlePostFixture(staff, origin);
      const writer = await inviteAuthor(page, await openViewer(), mailUrl, origin);
      const first = { id: owner.id, name: fixture.name, slug: "test" };
      const second = { id: writer.id, name: writer.name, slug: writer.slug };
      const authors = [{ id: first.id }, { id: second.id }];
      const posts = admin + "posts/";
      const fields = {
        title: fixture.title,
        slug: fixture.slug,
        status: "published",
        lexical: content(fixture.body).lexical,
        authors,
      };
      const created = await staff.post(posts, { data: { posts: [fields] } });
      expect(created.status()).toBe(201);
      const [post] = (await created.json()).posts;
      expect(post).toMatchObject({ authors: [first, second], primary_author: first });
      const path = posts + post.id + "/";
      async function current() {
        const response = await staff.get(path);
        expect(response.status()).toBe(200);
        return (await response.json()).posts[0];
      }

      async function compare(stage: string, primary: string) {
        await Promise.all(
          [first, second].map(async (author) => {
            const archive = "/author/" + author.slug + "/rss/";
            const label = stage + " " + archive;
            const response = await read(archive);
            expect.soft(response.status, label).toBe(200);
            const feed = await inspectFeed(page, await response.text());
            expect.soft(feed.title, label).toBe(author.name + " - " + fixture.site);
            expect.soft(feed.self, label).toEqual([{ rel: "self", href: origin + archive }]);
            const items = [...feed.items];
            if (stage === "first after reorder" && author === second) {
              if (import.meta.env.MODE === "changed-membership") items.pop();
              if (import.meta.env.MODE === "changed-creator" && items.length) {
                items[0] = { ...items[0], creators: [first.name] };
              }
            }
            expect.soft(items.length, label + " item membership").toBe(1);
            for (const item of items) {
              expect.soft(item.guid, label + " GUID").toBe(post.id);
              expect
                .soft(item.link, label + " article link")
                .toBe(origin + "/" + fixture.slug + "/");
              expect.soft(item.creators, label + " primary creator").toEqual([primary]);
            }
          }),
        );
      }

      await compare("initial", first.name);
      await compare("warm", first.name);
      const revision = await current();
      expect(revision).toMatchObject({ id: post.id, authors: [first, second] });
      const update = await staff.put(path, {
        data: { posts: [{ updated_at: revision.updated_at, authors: [...authors].reverse() }] },
      });
      expect(update.status()).toBe(200);
      await compare("first after reorder", second.name);
      await compare("repeat after reorder", second.name);
      expect(await current()).toMatchObject({
        id: post.id,
        slug: fixture.slug,
        status: "published",
        authors: [second, first],
        primary_author: second,
      });
    },
    { port: 28433 },
  );
});

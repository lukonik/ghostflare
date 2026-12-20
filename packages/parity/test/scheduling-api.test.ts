import type { APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";

const minute = 60_000;
const iso = (time: number) => new Date(time).toISOString();
type Entry = {
  id: string;
  title: string;
  slug: string;
  uuid: string;
  updated_at: string;
  published_at: string | null;
  status: string;
  url: string;
};
const body = (post: Entry) => post.title + " has a new timetable.";
const posts = admin + "posts/";
const schedule = (time: number) => ({ status: "scheduled", published_at: iso(time) });

async function checked(response: APIResponse, status = 200) {
  expect(response.status(), new URL(response.url()).pathname).toBe(status);
  return response.json();
}

test("Only due publications become visible, including after overlapping or missed deliveries", async () => {
  await withMemberPublication(
    async ({ page, origin, password, read, mailUrl, tick }) => {
      assert(tick, "The scheduling fixture needs a controlled clock");
      const api = page.request;
      const login = await api.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(login.status()).toBe(201);
      await singlePostFixture(api, origin);
      const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key, "Expected a publication key");
      const mailCount = async () => (await (await fetch(mailUrl)).json()).length;
      const initialMail = await mailCount();

      const save = (title: string, fields: object = {}, type = "posts") =>
        api.post(admin + type + "/", {
          data: {
            [type]: [
              { title, lexical: content(title + " has a new timetable.").lexical, ...fields },
            ],
          },
        });
      async function create(title: string, fields: object = {}, type = "posts"): Promise<Entry> {
        return (await checked(await save(title, fields, type), 201))[type][0];
      }
      const edit = (post: Entry, fields: object) =>
        api.put(posts + post.id + "/", {
          data: { posts: [{ updated_at: post.updated_at, ...fields }] },
        });
      async function change(post: Entry, fields: object): Promise<Entry> {
        const response = await edit(post, fields);
        const saved = (await checked(response)).posts[0];
        expect(response.headers()["x-cache-invalidate"]).toContain("/p/" + post.uuid + "/");
        return saved;
      }
      async function current(post: Entry) {
        return (await checked(await api.get(posts + post.id + "/?include=email,newsletter")))
          .posts[0];
      }
      async function invalid(response: APIResponse, action: string, context: string) {
        expect((await checked(response, 422)).errors[0]).toMatchObject({
          type: "ValidationError",
          message: "Validation error, cannot " + action + " post.",
          context,
        });
      }
      const due = Math.ceil(Date.now() / minute) * minute + 20 * minute;
      const later = due + 15 * minute;
      for (const [published_at, reason] of [
        [undefined, "Value in published_at cannot be blank."],
        ["bad date", "Validation failed for published_at."],
        ["2001-02-03T04:05:06Z", "Date must be at least -2 minutes in the future."],
      ] as const) {
        await invalid(await save("Invalid", { status: "scheduled", published_at }), "save", reason);
      }

      const draft = await create("Island ferry");
      const first = await change(draft, schedule(due));
      expect(first).toMatchObject({ ...schedule(due), url: origin + "/p/" + first.uuid + "/" });
      await invalid(
        await edit(first, { published_at: null }),
        "edit",
        "Value in published_at cannot be blank.",
      );
      const canceled = await change(await create("Night ferry", schedule(due)), {
        status: "draft",
      });
      // Omitting the field retains the date. The Admin button explicitly clears it.
      expect(canceled).toMatchObject({ status: "draft", published_at: iso(due) });
      const original = await create("Car ferry", schedule(due));
      const moved = await change(original, { published_at: iso(later) });
      expect(moved).toMatchObject(schedule(later));
      const removed = await create("Retired ferry", schedule(due));
      expect((await api.delete(posts + removed.id + "/")).status()).toBe(204);
      const directions = await create("Dock directions", schedule(due), "pages");
      const planned = async () =>
        (await checked(await api.get(posts + "?filter=status:scheduled"))).posts;
      expect(await planned()).toMatchObject([{ id: moved.id }, { id: first.id }]);

      async function surfaces(entry: Entry, visible: boolean, warm = false) {
        const resource = entry === directions ? "pages" : "posts";
        const slug = "/" + entry.slug + "/";
        const contentPath = "/ghost/api/content/" + resource + "/slug" + slug;
        const article = await read(slug);
        const result = await read(contentPath + "?key=" + key);
        for (const [name, response] of [
          [slug, article],
          [contentPath, result],
        ] as const) {
          expect(response.status, name).toBe(visible ? 200 : 404);
          if (worker && warm && visible)
            expect(response.headers.get("x-ghostflare-cache"), name).toBe("HIT");
          const raw = await response.text();
          expect(raw.includes(entry.title), name).toBe(visible);
          expect(raw.includes(body(entry)), name).toBe(visible);
          if (response === result && visible) {
            const [item] = JSON.parse(raw)[resource];
            expect(item).toMatchObject({
              id: entry.id,
              url: origin + slug,
              html: content(body(entry)).html,
            });
            const observed =
              import.meta.env.MODE === "changed" ? due + minute : Date.parse(item.published_at);
            expect(observed, "Content API retains the scheduled instant").toBe(
              Date.parse(entry.published_at!),
            );
          }
        }
      }
      async function listing(live: Entry[], warm = false) {
        const home = await read("/");
        const result = await read("/ghost/api/content/posts/?key=" + key);
        for (const response of [home, result]) {
          expect(response.status).toBe(200);
          if (worker && warm) expect(response.headers.get("x-ghostflare-cache")).toBe("HIT");
        }
        const html = await home.text();
        const raw = await result.text();
        for (const entry of [first, canceled, moved, removed, directions]) {
          expect(html.includes(entry.title), entry.title).toBe(live.includes(entry));
          expect(raw.includes(entry.title), entry.title).toBe(live.includes(entry));
          expect(raw.includes(body(entry)), entry.title).toBe(live.includes(entry));
        }
        const browse = JSON.parse(raw);
        expect(browse.meta.pagination.total).toBe(live.length);
        expect(browse.posts.map((item: Entry) => item.id)).toEqual(live.map((item) => item.id));
      }
      // Ghost's signed endpoint permits delivery within five minutes either
      // side. Send stale callbacks outside that window. No early callback is
      // sent by Ghost's actual timer one minute before the scheduled instant.
      async function deliver(time: number, slot: number, copies: number, publications: number) {
        const counts = await tick!(time, slot, copies);
        if (counts) {
          expect(counts).toHaveLength((slot === due ? 5 : 1) * copies);
          expect(counts.reduce((sum, n) => sum + n, 0)).toBe(publications);
        }
      }

      await listing([]);
      await deliver(due - 7 * minute, due, 1, 0);
      await deliver(due - minute, due, worker ? 1 : 0, 0);
      for (const entry of [first, canceled, moved, removed, directions])
        await surfaces(entry, false);
      await listing([], true);
      expect(await current(first)).toMatchObject({
        ...schedule(due),
        updated_at: first.updated_at,
      });
      // Leave a local edit open across the deadline. It must neither be
      // discarded by the status refresh nor enter the public publication.
      await page.clock.install({ time: due - minute });
      await page.route("https://fonts.bunny.net/css?**", (route) =>
        route.fulfill({ contentType: "text/css", body: "" }),
      );
      await page.goto("/ghost/#/editor/post/" + first.id + "/");
      const status = page.getByTestId("editor-status");
      await status.filter({ hasText: "Scheduled" }).waitFor();
      await page.getByTestId("editor-body").getByText(body(first), { exact: true }).waitFor();
      const title = page.getByTestId("editor-title-input");
      const localTitle = "Next crossing";
      await title.fill(localTitle);
      await deliver(due, due, 2, 2);
      await page.clock.fastForward(minute);
      await status.filter({ hasText: "Published" }).waitFor();
      expect(await title.inputValue()).toBe(localTitle);
      const live = await current(first);
      expect(live).toMatchObject({
        title: first.title,
        status: "published",
        published_at: iso(due),
        email: null,
        newsletter: null,
      });
      expect(live.updated_at).not.toBe(first.updated_at);
      await surfaces(first, true);
      await surfaces(directions, true);
      await listing([first]);
      expect((await checked(await edit(first, { status: "draft" }), 409)).errors[0].code).toBe(
        "UPDATE_COLLISION",
      );
      await invalid(
        await edit(live, schedule(later)),
        "edit",
        "Your post is already published, please reload your page.",
      );
      await deliver(due + minute, due, 1, 0);
      expect((await current(first)).updated_at).toBe(live.updated_at);
      expect(await planned()).toMatchObject([{ id: moved.id }]);
      await surfaces(first, true, true);
      await listing([first], true);
      for (const entry of [canceled, moved, removed]) await surfaces(entry, false);
      expect(await current(moved)).toMatchObject({
        ...schedule(later),
        updated_at: moved.updated_at,
      });
      // Miss the second deadline, then deliver late and repeat the same tick.
      await deliver(later + 9 * minute, later, 1, 1);
      await surfaces(moved, true);
      await listing([moved, first]);
      const second = await current(moved);
      expect(second).toMatchObject({ status: "published", published_at: iso(later), email: null });
      await deliver(later + 9 * minute, later, 1, 0);
      expect((await current(moved)).updated_at).toBe(second.updated_at);
      await listing([moved, first], true);
      await surfaces(canceled, false);
      expect(await current(canceled)).toMatchObject({
        status: "draft",
        updated_at: canceled.updated_at,
      });
      expect(await planned()).toHaveLength(0);
      expect(await mailCount()).toBe(initialMail);
      if (worker) {
        // The Worker can adopt the new revision for a pure Cron transition.
        await page.getByRole("button", { name: "Update", exact: true }).click();
        await expect.poll(async () => (await current(first)).title).toBe(localTitle);
      }
    },
    { port: 2392, controlClock: true, secondReader: true },
  );
});

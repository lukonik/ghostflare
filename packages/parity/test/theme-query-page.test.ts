import type { APIRequestContext } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { json, signInReader, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { archive, themeApi, themes } from "../theme-helpers";

const mode = import.meta.env.MODE;
const control = "south-first";
const candidate = "south-second";
const protectedBodies = new Map([
  [9, "The night ferry leaves from the west pier."],
  [5, "The tide turns at the private jetty."],
]);
const path = "/tag/north/";

function queryTheme(name: string, queryPage?: 1 | 2) {
  const card = worker
    ? '<h2><a href="{{ item.url }}">{{ item.title }}</a></h2>{{ item.html }}'
    : '<h2><a href="{{url}}">{{title}}</a></h2>{{html}}';
  let rows = worker
    ? `{% for item in posts %}${card}{% endfor %}`
    : `{{#foreach posts}}${card}{{/foreach}}`;
  if (queryPage) {
    const second = queryPage === 2;
    rows = worker
      ? `{% get posts, tag: 'south', limit: 2${second ? ", page: 2" : ""} %}${rows}`
      : `{{#get "posts" filter="tag:south" limit="2"${second ? ' page="2"' : ""} as |south|}}{{#foreach south}}${card}{{/foreach}}{{/get}}`;
  }
  const pages = ["page", "limit", "pages", "total", "prev", "next"]
    .map((field) => `{{ pagination.${field} }}`)
    .join("|");
  const head = worker ? "" : "{{ghost_head}}";
  const foot = worker ? "" : "{{ghost_foot}}";
  return archive(name, "South ferries", true, {
    "package.json": JSON.stringify({
      name,
      version: "1.0.0",
      author: { email: fixture.email },
      keywords: ["ghost-theme"],
      config: { posts_per_page: 2, card_assets: true },
    }),
    [worker ? "index.liquid" : "index.hbs"]:
      `<!doctype html><html><head>${head}</head><body><main>${rows}<p id="outer">${pages}</p></main>${foot}</body></html>`,
  });
}

async function seed(staff: APIRequestContext) {
  // South in descending publication order is 9, 7, 5, 3, 1. North has four matches.
  for (const day of [4, 3, 8, 9, 2, 1, 5, 6, 7]) {
    const post = {
      title: "Ferry " + day,
      slug: "ferry-" + day,
      status: "published",
      published_at: `2025-05-0${day}T00:00:00.000Z`,
      tags: [day % 2 ? "South" : "North"],
      visibility: protectedBodies.has(day) ? "paid" : "public",
      lexical: content(protectedBodies.get(day) ?? "Open crossing " + day).lexical,
    };
    const response = await staff.post(admin + "posts/", { data: { posts: [post] } });
    expect(response.status(), post.title).toBe(201);
  }
  const draft = { title: "Unpublished crossing", tags: ["South"], status: "draft" };
  expect((await staff.post(admin + "posts/", { data: { posts: [draft] } })).status()).toBe(201);
}

test("South query paging is independent of the first North archive page", async () => {
  await withMemberPublication(
    async ({ origin, page, password, mailUrl, openViewer }) => {
      await staffLogin(page, fixture.email, password);
      const staff = page.request;
      await seed(staff);
      const tier = { name: "South", currency: "usd", monthly_price: 800, yearly_price: 8000 };
      const created = await staff.post(admin + "tiers/", { data: { tiers: [tier] } });
      const [pass] = (await json(created, 201, "Create local tier")).tiers;
      const member = await openViewer();
      const email = "ferry@example.test";
      const id = await signInReader(member, page, mailUrl, email, "Passenger", 1);
      const grant = await staff.put(admin + "members/" + id + "/", {
        data: { members: [{ id, email, tiers: [{ id: pass.id }] }] },
      });
      expect((await json(grant, 200, "Grant complimentary access")).members[0].comped).toBe(true);
      const account = await json(await member.request.get("/members/api/member/"), 200, "Reader");
      expect(account).toMatchObject({ paid: true, status: "comped" });
      const guest = await openViewer();

      async function checkActive(name: string) {
        const active = await json(await staff.get(themes + "active/"), 200, "Active theme");
        expect(active.themes).toMatchObject([{ name, active: true }]);
      }

      async function installed() {
        const listing = await json(await staff.get(themes), 200, "Installed themes");
        return listing.themes.map((theme: { name: string }) => theme.name).sort() as string[];
      }

      async function checkArchive(
        numbers: number[],
        options: { probe?: boolean; route?: string; metadata?: string } = {},
      ) {
        const { probe, route = path, metadata = "1|2|2|4||2" } = options;
        for (const viewer of [guest, member, guest]) {
          const response = await viewer.request.get(route, { maxRedirects: 0 });
          expect(response.status()).toBe(200);
          const html = await response.text();
          const rows = [...html.matchAll(/<h2><a href="([^"]+)">([^<]+)<\/a><\/h2>/g)].map(
            ([, href, title]) => [title, new URL(href, origin).href],
          );
          const outer = html.match(/<p id="outer">([^<]*)<\/p>/)?.[1];
          for (const [day, body] of protectedBodies) {
            expect(html.includes(body), "Paid body " + day + " in South query").toBe(
              viewer === member && numbers.includes(day),
            );
          }
          for (const day of numbers) {
            if (!protectedBodies.has(day)) expect(html).toContain("Open crossing " + day);
          }
          if (probe && mode === "changed-inner") rows[0] = ["Ferry 1", origin + "/ferry-1/"];
          expect(
            rows,
            options.route ? "Archive rows " + route : "South query membership and links",
          ).toEqual(numbers.map((day) => ["Ferry " + day, origin + "/ferry-" + day + "/"]));
          expect(
            probe && mode === "changed-outer" ? "2|2|2|4|1|" : outer,
            options.route ? "Archive pagination " + route : "North pagination",
          ).toBe(metadata);
        }
      }

      const { upload, activate } = themeApi(page);
      const plain = "ferry-archive";
      const baseline = await upload(queryTheme(plain));
      expect((await json(baseline, 200, "Upload plain archive")).themes).toMatchObject([
        { name: plain, active: false },
      ]);
      await checkActive("source");
      await activate(plain);
      await checkActive(plain);
      await checkArchive([8, 6], { route: path });
      await checkArchive([9, 7], { route: "/tag/south/", metadata: "1|2|3|5||2" });
      await checkArchive([5, 3], { route: "/tag/south/page/2/", metadata: "2|2|3|5|1|3" });
      await checkArchive([1], { route: "/tag/south/page/3/", metadata: "3|2|3|5|2|" });

      const first = await upload(queryTheme(control, 1));
      expect((await json(first, 200, "Upload first query")).themes).toMatchObject([
        { name: control, active: false },
      ]);
      await checkActive(plain);
      await activate(control);
      await checkActive(control);
      await checkArchive([9, 7]);
      const original = await installed();
      expect(original).toContain(control);
      expect(original).not.toContain(candidate);

      if (worker) {
        // Handlebars accepts other page values. Keep the Liquid extension bounded.
        for (const args of [
          "limit: 2, page: 2",
          "tag: 'south', limit: 2, page: pagination.page",
          "tag: 'south', limit: 2, page: 2, page: 2",
          "tag: 'south', limit: 2, page: 3",
        ]) {
          const broken = archive(candidate, "Invalid query", true, {
            "index.liquid": `{% get posts, ${args} %}`,
          });
          const refusal = await json(await upload(broken), 422, args);
          expect(refusal.errors).toMatchObject([
            {
              type: "ThemeValidationError",
              message: `Theme "${candidate}" is not compatible or contains errors.`,
            },
          ]);
          expect(await installed()).toEqual(original);
          await checkActive(control);
        }
      }
      const second = await upload(queryTheme(candidate, 2));
      await checkActive(control);
      const names = await installed();
      expect((await json(second, 200, "Upload second query")).themes).toMatchObject([
        { name: candidate, active: false },
      ]);
      expect(names).toEqual([...original, candidate].sort());
      await checkArchive([9, 7]);
      await activate(candidate);
      await checkActive(candidate);
      await checkArchive([5, 3], { probe: true });
    },
    { port: 28338, complimentaryTiers: true },
  );
});

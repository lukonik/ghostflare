import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import {
  admin,
  followLink,
  identity,
  requestLink,
  withMemberPublication,
  worker,
} from "../member-helpers";
import { singlePostFixture } from "../publication";
import { relatedArchive, relatedTheme } from "../related-helpers";
import { themeApi, themes } from "../theme-helpers";

const changed = import.meta.env.MODE === "changed";
const tag = "Harbor crossings";
const otherTag = "Port notices";
const memberEmail = "reader@example.test";

function entry(
  title: string,
  slug: string,
  day: number,
  body: string,
  visibility: "public" | "members" = "public",
) {
  return { title, slug, published_at: `2026-01-${day}T08:00:00.000Z`, body, visibility };
}

const current = entry(fixture.title, fixture.slug, 22, fixture.body);
const unrelated = entry(
  "Pier closure",
  "pier-closure",
  21,
  "Maintenance closes the north pier at noon.",
);
const members = entry(
  "After the last sailing",
  "last-sailing",
  20,
  "Lantern crews meet at the east gate.",
  "members",
);
const reviewed = entry(
  "Friday crossings",
  "friday-crossings",
  19,
  "Friday manifests list two spare launches.",
);
const charts = entry(
  "Channel soundings",
  "channel-soundings",
  18,
  "Channel surveyors marked a submerged cable.",
  "members",
);
const older = entry(
  "The morning watch",
  "morning-watch",
  17,
  "Crews report a clear passage into port.",
);
const oldest = entry(
  "Ferry bell repairs",
  "bell-repairs",
  16,
  "The ferry bell returns to service on Tuesday.",
);
const draft = entry(
  "Draft tide table",
  "draft-tide-table",
  24,
  "Draft high water estimates await review.",
);
const standalone = entry(
  "About the harbor",
  "about-the-harbor",
  23,
  "The harbor council publishes this guide.",
);
const restricted = { ...reviewed, visibility: "members" } as const;
const path = `/${current.slug}/`;

type Entry = ReturnType<typeof entry>;
type Theme = "source" | "fixture";
type Cache = "MISS" | "HIT" | "BYPASS";

const selectors = {
  source: {
    region: "section.gh-container:has(h2.gh-container-title)",
    card: ".gh-feed > .gh-card",
    title: ".gh-card-title",
    link: ".gh-card-title a, a.gh-card-link",
    excerpt: ".gh-card-excerpt",
  },
  fixture: {
    region: "section.related",
    card: ".related-grid > .related-card",
    title: "h3",
    link: "h3 a",
    excerpt: ".summary",
  },
};

async function seed(
  staff: Page,
  item: Entry,
  tags = [tag],
  status = "published",
  resource = "posts",
) {
  const { body, ...record } = item;
  const response = await staff.request.post(admin + resource + "/", {
    data: { [resource]: [{ ...record, lexical: content(body).lexical, tags, status }] },
  });
  expect(response.status(), `Create ${item.title}`).toBe(201);
  const [saved] = (await response.json())[resource];
  expect(saved).toMatchObject({
    title: item.title,
    slug: item.slug,
    status,
    visibility: item.visibility,
  });
  return saved as { id: string; updated_at: string; uuid: string };
}

async function edit(
  staff: Page,
  post: Awaited<ReturnType<typeof seed>>,
  changes: Record<string, unknown>,
) {
  const response = await staff.request.put(`${admin}posts/${post.id}/`, {
    data: { posts: [{ ...changes, updated_at: post.updated_at }] },
  });
  expect(response.status()).toBe(200);
  expect(response.headers()["x-cache-invalidate"]).toBe("/*");
  const [saved] = (await response.json()).posts;
  return saved;
}

async function cards(page: Page, theme: Theme, html: string | null) {
  return page.evaluate(
    ({ html, selector, theme, url }) => {
      const doc = html === null ? document : new DOMParser().parseFromString(html, "text/html");
      const region = doc.querySelector(selector.region);
      return Array.from(region?.querySelectorAll(selector.card) ?? [], (card) => {
        const text = (selector: string) => card.querySelector(selector)?.textContent?.trim() ?? "";
        const href = card.querySelector(selector.link)?.getAttribute("href");
        return {
          title: text(selector.title),
          href: href && new URL(href, url).href,
          excerpt: text(selector.excerpt),
          ...(theme === "fixture" && {
            slug: card.getAttribute("data-slug"),
            access: card.getAttribute("data-access"),
            author: text(".byline"),
            html: text(".escaped-html"),
            nestedBody: card.querySelector(".escaped-html > *") !== null,
          }),
        };
      });
    },
    { html, selector: selectors[theme], theme, url: page.url() },
  );
}

function compare(
  observed: Awaited<ReturnType<typeof cards>>,
  url: string,
  theme: Theme,
  entries: Entry[],
  member: boolean,
  surface: string,
) {
  const expected = entries.map((item) => {
    const allowed = item.visibility === "public" || member;
    return {
      title: item.title,
      href: new URL(`/${item.slug}/`, url).href,
      excerpt: allowed ? item.body : "",
      ...(theme === "fixture" && {
        slug: item.slug,
        access: String(allowed),
        author: fixture.name,
        html: allowed ? content(item.body).html : "",
        nestedBody: false,
      }),
    };
  });
  expect(observed, `${theme} ${surface} lists the eligible cards in publication order`).toEqual(
    expected,
  );
}

function excludeBodies(html: string, entries: Entry[], surface: string) {
  for (const { body, title } of entries) {
    expect(html, `${surface} excludes protected text from ${title}`).not.toContain(
      body.split(" ").slice(0, 3).join(" "),
    );
  }
}

async function checkPage(
  page: Page,
  theme: Theme,
  entries: Entry[],
  member: boolean,
  cache: Cache,
  hidden: Entry[] = [members, charts],
) {
  const response = await page.goto(path, { waitUntil: "domcontentloaded" });
  assert(response, `Read ${path}`);
  expect(response.status()).toBe(200);
  if (worker) {
    expect(response.headers()["x-ghostflare-cache"]).toBe(cache);
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
  const body = await response.text();
  const dom = await page.content();
  if (!member) {
    excludeBodies(body, hidden, "Raw HTML");
    excludeBodies(dom, hidden, "Rendered DOM");
  }
  const heading = page.getByRole("heading", { name: current.title, level: 1, exact: true });
  expect(await heading.isVisible()).toBe(true);
  const region = page.locator(selectors[theme].region);
  expect(
    await region
      .getByRole("heading", { name: theme === "source" ? "Read more" : "Related crossings" })
      .isVisible(),
  ).toBe(true);
  const raw = await cards(page, theme, body);
  // Change only the observed order in the boundary assertion. The fixture and
  // response are the same as in an ordinary run.
  if (changed && theme === "fixture" && !member) [raw[0], raw[1]] = [raw[1], raw[0]];
  compare(raw, page.url(), theme, entries, member, "raw HTML");
  compare(await cards(page, theme, null), page.url(), theme, entries, member, "rendered DOM");
}

async function capture(page: Page, theme: Theme, member: boolean) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const { region, card } = selectors[theme];
  const width = page.viewportSize()?.width;
  assert(width);
  for (const item of await page.locator(region).locator(card).all()) {
    const box = await item.boundingBox();
    assert(box);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  }
  await page.locator(region).screenshot({
    path: `test-results/related/${worker ? "worker" : "ghost"}-${theme}-${member ? "member" : "reader"}-${width}.png`,
    animations: "disabled",
  });
}

test("Active layouts and related cards reflect publication filters and each viewer's access", async () => {
  await withMemberPublication(
    async ({ page: staff, openViewer, password, mailUrl, read, origin }) => {
      const login = await staff.request.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(login.status()).toBe(201);
      const { upload, activate } = themeApi(staff);
      const active = await staff.request.get(themes + "active/");
      expect((await active.json()).themes).toMatchObject([
        { name: "source", active: true, package: { version: "1.7.7" } },
      ]);
      await singlePostFixture(staff.request, origin);
      const article = await seed(staff, current);
      const alone = await read(path);
      expect(alone.status).toBe(200);
      const initial = await alone.text();
      expect(initial).toContain(current.title);
      expect(initial).not.toContain("Read more</h2>");
      // Creation order differs from publication order. The older entry also
      // matches on a secondary tag.
      await seed(staff, oldest);
      await seed(staff, unrelated, [otherTag]);
      const latest = await seed(staff, members);
      await seed(staff, older, [otherTag, tag]);
      const soundings = await seed(staff, charts);
      const friday = await seed(staff, reviewed);
      const preview = await seed(staff, draft, [tag], "draft");
      await seed(staff, standalone, [tag], "published", "pages");

      const reader = await openViewer();
      const member = await openViewer();
      await member.goto("/");
      await requestLink(member, "signup", memberEmail);
      await followLink(member, mailUrl, "signup", 1, memberEmail);
      await identity(member, true, memberEmail);
      await identity(reader, false);
      for (const viewer of [reader, member]) {
        expect((await viewer.request.get(admin + "users/me/")).status()).toBe(403);
      }

      async function checkOther(theme: Theme, entries: Entry[], cache: Cache, hidden?: Entry[]) {
        const response = await read(path);
        expect(response.status).toBe(200);
        if (worker) expect(response.headers.get("x-ghostflare-cache")).toBe(cache);
        const body = await response.text();
        excludeBodies(body, hidden ?? [members, charts], "Independent reader HTML");
        compare(
          await cards(reader, theme, body),
          origin + path,
          theme,
          entries,
          false,
          "independent reader HTML",
        );
      }

      // A preview link simulates the audience of one draft only. The
      // publication still gates every other article for the actual viewer.
      for (const viewer of [reader, member]) {
        for (const query of [
          "",
          "?member_status=anonymous",
          "?member_status=free",
          "?member_status=paid",
        ]) {
          const response = await viewer.request.get("/p/" + preview.uuid + "/" + query);
          expect(response.status(), "Open draft preview " + query).toBe(200);
          const html = await response.text();
          expect(html.includes(draft.body)).toBe(true);
          expect(html.includes(members.title)).toBe(true);
          expect(html.includes(members.body), "Related access in preview " + query).toBe(
            viewer === member,
          );
          const locks = await viewer.evaluate((body) => {
            const doc = new DOMParser().parseFromString(body, "text/html");
            return doc.querySelectorAll(".gh-card-meta svg").length;
          }, html);
          expect(locks, "Related locks in preview " + query).toBe(viewer === member ? 0 : 1);
          if (worker) expect(response.headers()["cache-control"]).toContain("no-store");
        }
      }

      const sourceEntries = [unrelated, members, reviewed, charts];
      let cache: Cache = "MISS";
      for (const viewport of [
        { width: 1280, height: 800 },
        { width: 390, height: 844 },
      ]) {
        for (const viewer of [reader, member]) {
          await viewer.setViewportSize(viewport);
          await checkPage(
            viewer,
            "source",
            sourceEntries,
            viewer === member,
            viewer === member ? "BYPASS" : cache,
          );
          await capture(viewer, "source", viewer === member);
        }
        cache = "HIT";
      }
      // Both local Workers share the named cache. The second reader should
      // hit the entry warmed by the first one before the theme swap.
      await checkOther("source", sourceEntries, "HIT");
      const uploaded = await upload(relatedArchive());
      expect(uploaded.status(), "Upload the shared layout and card partial").toBe(200);
      expect((await uploaded.json()).themes).toMatchObject([{ name: relatedTheme, active: false }]);
      await checkPage(reader, "source", sourceEntries, false, "HIT");
      await activate(relatedTheme);

      expect((await reader.goto("/"))?.status()).toBe(200);
      expect(await reader.title()).toBe(fixture.site);
      expect(
        await reader.getByRole("heading", { name: "Crossing reports", level: 1 }).isVisible(),
      ).toBe(true);
      expect(await reader.locator(".journal-name").innerText()).toBe(fixture.site);

      const related = [members, reviewed, charts, older];
      for (const viewport of [
        { width: 1280, height: 800 },
        { width: 390, height: 844 },
      ]) {
        for (const viewer of [reader, member]) {
          await viewer.setViewportSize(viewport);
          await checkPage(viewer, "fixture", related, viewer === member, "BYPASS");
          expect(await viewer.locator(".journal-name").innerText()).toBe(fixture.site);
          await capture(viewer, "fixture", viewer === member);
        }
      }
      await checkPage(reader, "fixture", related, false, "BYPASS");
      await checkOther("fixture", related, "BYPASS");

      expect((await edit(staff, friday, { visibility: "members" })).visibility).toBe("members");
      const retagged = await edit(staff, latest, { tags: [otherTag] });
      expect(retagged.tags).toMatchObject([{ name: otherTag }]);
      const afterEdit = [restricted, charts, older, oldest];
      const hidden = [members, restricted, charts];
      for (const viewer of [member, member, reader, reader, member]) {
        await checkPage(viewer, "fixture", afterEdit, viewer === member, "BYPASS", hidden);
      }
      await checkOther("fixture", afterEdit, "BYPASS", hidden);

      expect((await edit(staff, soundings, { status: "draft" })).status).toBe("draft");
      const belowLimit = [restricted, older, oldest];
      await checkPage(reader, "fixture", belowLimit, false, "BYPASS", hidden);
      await checkPage(member, "fixture", belowLimit, true, "BYPASS", hidden);

      // A tag with no other posts must not broaden the filtered query.
      await edit(staff, article, { tags: ["Outbound only"] });
      await checkPage(reader, "fixture", [], false, "BYPASS", hidden);
      await checkPage(member, "fixture", [], true, "BYPASS", hidden);
      await activate("source");
      const restored = [unrelated, members, restricted, older];
      await checkPage(member, "source", restored, true, "BYPASS", hidden);
      // After edits, let the second Worker fill the new revision first.
      await checkOther("source", restored, "MISS", hidden);
      await checkPage(reader, "source", restored, false, "HIT", hidden);
      await checkOther("source", restored, "HIT", hidden);
    },
    { port: 2415, secondReader: true },
  );
});

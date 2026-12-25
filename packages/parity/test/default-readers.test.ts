import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { json, settings, signInReader, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, type MailPublication, withMemberPublication, worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const posts = admin + "posts/";
const api = "/ghost/api/content/posts/";
const audiences = ["members", "paid", "tiers", "public"] as const;
type Audience = (typeof audiences)[number];
type Reader = "guest" | "free" | "matching" | "other";

function article(visibility: Audience) {
  const preview = `The ${visibility} ferry is boarding.`;
  const marker = `Ledger-${visibility}-dispatch`;
  const body = marker + " lists the landing time.";
  const { root } = JSON.parse(content(preview).lexical);
  root.children.push(
    { type: "paywall", version: 1 },
    ...JSON.parse(content(body).lexical).root.children,
  );
  return {
    visibility,
    title: "Ferry " + visibility,
    slug: "ferry-" + visibility,
    preview,
    marker,
    body,
    lexical: JSON.stringify({ root }),
    html: `<p>${preview}</p><!--members-only--><p>${body}</p>`,
  };
}
const articles = audiences.map(article);
type Article = ReturnType<typeof article>;

async function choose(staff: Page, value: Audience, tier: string) {
  const edits: { key: string; value: string }[] = [{ key: "default_content_visibility", value }];
  if (value === "tiers")
    edits.push({ key: "default_content_visibility_tiers", value: JSON.stringify([tier]) });
  const saved = await staff.request.put(settings, { data: { settings: edits } });
  expect(saved.status(), "Save the next post's default").toBe(200);
}

function checkAudience(
  post: { tiers: { id: string }[] },
  { slug, visibility, html }: Article,
  status: "draft" | "published",
  tier: string,
) {
  expect(post, "Saved " + slug + " audience").toMatchObject({ slug, status, visibility, html });
  if (visibility === "tiers") expect(post.tiers.map(({ id }) => id)).toEqual([tier]);
}

async function publish(staff: Page, entry: Article, next: Audience, tier: string) {
  // Only the publication decides who can read this article. Change the
  // setting between draft and publication to catch accidental reassignment.
  const { title, lexical } = entry;
  const created = await staff.request.post(posts, {
    data: { posts: [{ title, lexical }] },
    params: { formats: "html,lexical" },
  });
  const [draft] = (await json(created, 201, "Create without an explicit audience")).posts;
  const path = posts + draft.id + "/?formats=html,lexical";
  checkAudience(draft, entry, "draft", tier);
  await choose(staff, next, tier);
  const [reopened] = (await json(await staff.request.get(path), 200, "Read the saved draft")).posts;
  checkAudience(reopened, entry, "draft", tier);
  const result = await staff.request.put(path, {
    data: { posts: [{ updated_at: draft.updated_at, status: "published" }] },
  });
  const [saved] = (await json(result, 200, "Publish without an audience edit")).posts;
  checkAudience(saved, entry, "published", tier);
  return { path, entry };
}

function allowed(visibility: Audience, reader: Reader) {
  if (visibility === "public") return true;
  if (visibility === "members") return reader !== "guest";
  if (visibility === "paid") return reader === "matching" || reader === "other";
  return reader === "matching";
}

async function source(page: Page, entry: Article, reader: Reader) {
  const url = "/" + entry.slug + "/";
  const response = await page.goto(url, { waitUntil: "domcontentloaded" });
  assert(response);
  expect(response.status()).toBe(200);
  if (worker && reader !== "guest") {
    expect(response.headers()["x-ghostflare-cache"]).toBe("BYPASS");
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
  const raw = await response.text();
  const section = page.locator(".gh-content");
  const full = allowed(entry.visibility, reader);
  const label = reader + " " + url;
  expect(raw).toContain("<p>" + entry.preview + "</p>");
  expect(await section.getByText(entry.preview, { exact: true }).isVisible()).toBe(true);
  expect(await section.getByText(entry.body, { exact: true }).isVisible(), label).toBe(full);
  expect(await section.locator(".gh-post-upgrade-cta").count(), label).toBe(full ? 0 : 1);
  const altered = changed && reader === "other" && entry.visibility === "tiers";
  const observed = altered ? raw + entry.body : raw;
  expect(observed.includes(full ? entry.body : entry.marker), label + " raw HTML").toBe(full);
  expect((await page.content()).includes(full ? entry.body : entry.marker), label + " DOM").toBe(
    full,
  );
}

async function keyed(page: Page, key: string, reader: Reader, selected: string) {
  // A member cookie alone never grants access through a keyed Content query.
  for (const path of [api, ...articles.map(({ slug }) => api + "slug/" + slug + "/")]) {
    const response = await page.request.get(path, {
      params: { key, formats: "html,plaintext", include: "tiers" },
    });
    const rows = (await json(response, 200, reader + " keyed Content read")).posts;
    const raw = await response.text();
    for (const { slug, visibility, marker, preview, body, html } of articles) {
      const access = visibility === "public";
      if (!access) expect(raw.includes(marker), reader + " " + path + " JSON " + slug).toBe(false);
      if (path !== api && !path.endsWith(slug + "/")) continue;
      const row = rows.find((post: { slug: string }) => post.slug === slug);
      const plaintext = access ? preview + "\n\n" + body : preview;
      expect(row, reader + " keyed " + slug).toMatchObject({
        slug,
        visibility,
        access,
        html: access ? html : "<p>" + preview + "</p>",
        plaintext,
        excerpt: plaintext,
      });
      if (visibility === "tiers")
        expect(row.tiers.map(({ id }: { id: string }) => id)).toEqual([selected]);
    }
  }
}

async function warmGuest(read: MailPublication["read"]) {
  for (const { slug, preview, body, marker, visibility } of articles) {
    for (const warm of [false, true]) {
      const response = await read("/" + slug + "/");
      expect(response.status).toBe(200);
      const raw = await response.text();
      expect(raw).toContain("<p>" + preview + "</p>");
      const full = visibility === "public";
      expect(raw.includes(full ? body : marker), "Second anonymous reader " + slug).toBe(full);
      if (worker && warm) expect(response.headers.get("x-ghostflare-cache")).toBe("HIT");
    }
  }
}

test("Changing the default preserves each draft's audience through publication and reader visits", async () => {
  await withMemberPublication(
    async ({ page: staff, password, mailUrl, openViewer, read }) => {
      await staffLogin(staff, fixture.email, password);
      const tiers: string[] = [];
      for (const name of ["Harbor Pass", "Channel Pass"]) {
        const created = await staff.request.post(admin + "tiers/", {
          data: { tiers: [{ name, monthly_price: 800, yearly_price: 8000, currency: "usd" }] },
        });
        const [tier] = (await json(created, 201, "Create a paid tier")).tiers;
        expect(tier.type).toBe("paid");
        tiers.push(tier.id);
      }
      const [harbor, channel] = tiers;
      expect(harbor).not.toBe(channel);
      await choose(staff, audiences[0], harbor);
      const published = [];
      for (const [index, entry] of articles.entries()) {
        published.push(
          await publish(staff, entry, audiences[(index + 1) % audiences.length], harbor),
        );
      }
      for (const { path, entry } of published) {
        const [post] = (await json(await staff.request.get(path), 200, "Recheck published access"))
          .posts;
        checkAudience(post, entry, "published", harbor);
      }

      const guest = await openViewer();
      const foundKey = (await (await guest.request.get("/")).text()).match(
        /data-key="([a-f0-9]+)"/,
      )?.[1];
      assert(foundKey, "Expected a Content API key");
      const key = foundKey;
      const readers = new Map<Reader, Page>([["guest", guest]]);
      for (const [reader, tier] of [
        ["free", undefined],
        ["matching", harbor],
        ["other", channel],
      ] as const) {
        const page = await openViewer();
        const email = reader + "@example.test";
        const id = await signInReader(page, staff, mailUrl, email, reader, readers.size);
        if (tier) {
          const result = await staff.request.put(admin + "members/" + id + "/", {
            data: { members: [{ id, email, tiers: [{ id: tier }] }] },
          });
          const [member] = (await json(result, 200, "Grant a complimentary tier")).members;
          expect(member).toMatchObject({ id, comped: true, tiers: [{ id: tier }] });
        }
        const account = await json(await page.request.get("/members/api/member/"), 200, reader);
        expect(account).toMatchObject({ email, paid: !!tier, status: tier ? "comped" : "free" });
        if (tier) expect(account.subscriptions).toMatchObject([{ tier: { id: tier } }]);
        readers.set(reader, page);
      }

      for (const reader of [
        "guest",
        "matching",
        "other",
        "free",
        "matching",
        "guest",
        "free",
        "other",
      ] as const) {
        const page = readers.get(reader);
        assert(page);
        for (const entry of articles) await source(page, entry, reader);
        await keyed(page, key, reader, harbor);
        if (reader === "matching") await warmGuest(read);
      }

      // A writer removes one of two default tiers on the first save.
      const policy = await staff.request.put(settings, {
        data: {
          settings: [
            { key: "default_content_visibility", value: "tiers" },
            { key: "default_content_visibility_tiers", value: JSON.stringify([harbor, channel]) },
          ],
        },
      });
      expect(policy.status()).toBe(200);
      const marker = "Reserved Harbor sailing instructions.";
      const restricted = content(marker);
      const data = {
        title: "Harbor route",
        lexical: restricted.lexical,
        visibility: "tiers",
        tiers: [{ id: harbor }],
      };
      const [initial] = (
        await json(
          await staff.request.post(posts, { data: { posts: [data] } }),
          201,
          "Narrow a new post",
        )
      ).posts;
      const path = posts + initial.id + "/";
      const [fresh] = (await json(await staff.request.get(path), 200, "Read narrowed post")).posts;
      const [live] = (
        await json(
          await staff.request.put(path, {
            data: { posts: [{ updated_at: fresh.updated_at, status: "published" }] },
          }),
          200,
          "Publish narrowed post",
        )
      ).posts;
      const [again] = (await json(await staff.request.get(path), 200, "Read published post")).posts;
      // A narrower explicit selection on create is a separate, open G15i
      // decision. Ghost retains the second default until a subsequent PUT.
      const ids = (post: { tiers: { id: string }[] }) => post.tiers.map(({ id }) => id).sort();
      const firstSelection = worker ? [harbor] : [harbor, channel].sort();
      for (const post of [initial, fresh, live, again]) {
        expect(post).toMatchObject({ id: initial.id, visibility: "tiers", slug: "harbor-route" });
        expect(ids(post)).toEqual(firstSelection);
      }
      async function checkNarrowed(removedHasAccess: boolean) {
        for (const [reader, page] of readers) {
          const response = await page.goto("/harbor-route/", { waitUntil: "domcontentloaded" });
          assert(response);
          expect(response.status()).toBe(200);
          const allowed = reader === "matching" || (reader === "other" && removedHasAccess);
          expect((await response.text()).includes(marker), reader + " narrowed HTML").toBe(allowed);
          expect(
            await page.locator(".gh-content").getByText(marker, { exact: true }).isVisible(),
            reader + " narrowed body",
          ).toBe(allowed);
        }
        const response = await guest.request.get(api + "slug/harbor-route/", {
          params: { key, include: "tiers" },
        });
        const [copy] = (await json(response, 200, "Narrowed Content API tiers")).posts;
        expect(ids(copy)).toEqual(removedHasAccess ? [harbor, channel].sort() : [harbor]);
        expect(copy.access).toBe(false);
        expect(await response.text()).not.toContain(marker);
      }
      await checkNarrowed(!worker);
      const [repaired] = (
        await json(
          await staff.request.put(path, {
            data: {
              posts: [
                { updated_at: again.updated_at, visibility: "tiers", tiers: [{ id: harbor }] },
              ],
            },
          }),
          200,
          "Reapply the single tier",
        )
      ).posts;
      expect(ids(repaired)).toEqual([harbor]);
      await checkNarrowed(false);
    },
    { port: 2574, complimentaryTiers: true, secondReader: true },
  );
});

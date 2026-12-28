import type { APIResponse, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import {
  admin,
  entitlementChecks,
  followLink,
  requestLink,
  withMemberPublication,
  worker,
  type MailPublication,
} from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const postApi = "/ghost/api/content/posts/";
const tiers = [
  { name: "Harbor Pass", slug: "harbor-pass", monthly_price: 800, yearly_price: 8000 },
  { name: "Channel Pass", slug: "channel-pass", monthly_price: 1200, yearly_price: 12000 },
];

const articles = [
  {
    title: "Inside the harbor",
    slug: "inside-the-harbor",
    visibility: "tiers",
    preview: "Here is the public harbor briefing.",
    secret: "Lantern Ledger names the harbor departure points.",
  },
  {
    title: "Inside the channel",
    slug: "inside-the-channel",
    visibility: "paid",
    preview: "Here is the public channel briefing.",
    secret: "Compass Ledger names the channel departure points.",
  },
] as const;
type Article = (typeof articles)[number];

const viewers = [
  { label: "free", email: "quay-reader@example.test" },
  { label: "matching", email: "harbor-reader@example.test" },
  { label: "other-tier", email: "channel-reader@example.test" },
] as const;

async function json(response: APIResponse, status: number, action: string) {
  expect(response.status(), action).toBe(status);
  expect(response.headers()["content-type"], action).toMatch(/application\/json/i);
  return response.json();
}

function lexicalWithPaywall(article: Article) {
  const { root } = JSON.parse(content(article.preview).lexical);
  const { children } = JSON.parse(content(article.secret).lexical).root;
  root.children.push({ type: "paywall", version: 1 }, ...children);
  return JSON.stringify({ root });
}

async function publish(staff: Page, article: Article, tierId: string) {
  const lexical = lexicalWithPaywall(article);
  const created = await staff.request.post(admin + "posts/", {
    data: { posts: [{ title: article.title, lexical }] },
  });
  const [draft] = (await json(created, 201, "Save the Koenig paywall in a draft")).posts;
  expect(draft.slug).toBe(article.slug);

  const path = admin + "posts/" + draft.id + "/?formats=html,lexical";
  const published = await staff.request.put(path, {
    data: {
      posts: [
        {
          updated_at: draft.updated_at,
          status: "published",
          visibility: article.visibility,
          ...(article.visibility === "tiers" ? { tiers: [{ id: tierId }] } : {}),
        },
      ],
    },
  });
  const [saved] = (await json(published, 200, "Publish the post to its selected audience")).posts;
  const read = await staff.request.get(path);
  const [reopened] = (await json(read, 200, "Reopen the post in the Admin API")).posts;
  for (const post of [saved, reopened]) {
    expect(post).toMatchObject({
      id: draft.id,
      status: "published",
      visibility: article.visibility,
      html: `<p>${article.preview}</p><!--members-only--><p>${article.secret}</p>`,
    });
    expect(
      JSON.parse(post.lexical).root.children.map(({ type }: { type: string }) => type),
    ).toEqual(["paragraph", "paywall", "paragraph"]);
    if (article.visibility === "tiers") {
      expect(post.tiers.map(({ id }: { id: string }) => id)).toEqual([tierId]);
    }
  }
}

function checkMember(member: any, tierId: string | undefined, source: string) {
  expect(member.status, source).toBe(tierId ? "comped" : "free");
  expect(member.subscriptions, source).toHaveLength(tierId ? 1 : 0);
  if (tierId) {
    expect(member.subscriptions[0], source).toMatchObject({
      status: "active",
      current_period_end: null,
      tier: { id: tierId },
      plan: { nickname: "Complimentary" },
      price: { nickname: "Complimentary" },
    });
  }
}

async function setTier(staff: Page, member: { id: string; email: string }, tierId?: string) {
  const path = admin + "members/" + member.id + "/";
  const write = await staff.request.put(path, {
    data: { members: [{ ...member, tiers: tierId ? [{ id: tierId }] : [] }] },
  });
  const read = await staff.request.get(path, { params: { include: "tiers" } });
  for (const response of [write, read]) {
    const [result] = (
      await json(response, 200, "Set and independently read the complimentary tier")
    ).members;
    expect(result).toMatchObject({ ...member, comped: !!tierId });
    expect(result.tiers.map(({ id }: { id: string }) => id)).toEqual(tierId ? [tierId] : []);
    checkMember(result, tierId, "Admin API member");
  }
}

function checkRaw(raw: string, article: Article, allowed: boolean, surface: string) {
  const marker = article.secret.split(" ").slice(0, 2).join(" ");
  const check = changed ? expect.soft : expect;
  check(raw.includes(allowed ? article.secret : marker), surface + " gated paragraph").toBe(
    allowed,
  );
}

async function warmAnonymous(read: MailPublication["read"], key: string) {
  const params = new URLSearchParams({ key, fields: "slug,html,plaintext,excerpt" });
  for (const path of [
    postApi + "?" + params,
    ...articles.flatMap(({ slug }) => ["/" + slug + "/", postApi + "slug/" + slug + "/?" + params]),
  ]) {
    for (const warm of [false, true]) {
      const response = await read(path);
      expect(response.status).toBe(200);
      const raw = await response.text();
      for (const article of articles) {
        checkRaw(raw, article, false, "Anonymous second reader");
        if (path.startsWith(postApi + "?") || path.includes(article.slug)) {
          expect(raw.includes(article.preview), "Anonymous preview on second reader").toBe(true);
        }
      }
      if (worker && warm) expect(response.headers.get("x-ghostflare-cache")).toBe("HIT");
    }
  }
}

async function sourceArticle(
  page: Page,
  article: Article,
  allowed: boolean,
  viewer: string,
  capture: boolean,
) {
  const response = await page.goto("/" + article.slug + "/", { waitUntil: "domcontentloaded" });
  assert(response);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toMatch(/text\/html/i);
  if (worker && viewer !== "anonymous") {
    expect(response.headers()["x-ghostflare-cache"]).toBe("BYPASS");
    expect(response.headers()["cache-control"]).toContain("no-store");
  }

  const raw = await response.text();
  // Source's Read more query requests authors only. Without the tiers
  // relation Ghost cannot match a selected audience, even for its members.
  if (article.visibility === "paid") {
    const related = page.locator(".gh-card").filter({ hasText: articles[0].title });
    await related.waitFor();
    expect(await related.innerText()).toContain(articles[0].preview);
    checkRaw(raw, articles[0], false, viewer + " related tier card");
  }
  const stale = changed && capture && viewer === "revoked" && article.visibility === "paid";
  checkRaw(stale ? raw + article.secret : raw, article, allowed, viewer + " raw HTML");
  checkRaw(await page.content(), article, allowed, viewer + " DOM");
  expect(raw.includes(`<p>${article.preview}</p>`), "Preview in raw HTML").toBe(true);
  expect(await page.getByRole("heading", { name: article.title, level: 1 }).isVisible()).toBe(true);
  const section = page.locator(".gh-content");
  expect(await section.getByText(article.preview, { exact: true }).isVisible()).toBe(true);

  const callout = section.locator(".gh-post-upgrade-cta");
  if (allowed) {
    expect(await callout.count()).toBe(0);
    expect(await section.getByText(article.secret, { exact: true }).isVisible()).toBe(true);
  } else {
    const title =
      article.visibility === "tiers"
        ? "This post is for subscribers on the Harbor Pass tier only"
        : "This post is for paying subscribers only";
    expect(await callout.getByRole("heading", { name: title }).isVisible()).toBe(true);
    if (viewer === "anonymous") {
      expect(await callout.getByRole("link", { name: "Subscribe now" }).getAttribute("href")).toBe(
        "#/portal/signup",
      );
      expect(await callout.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe(
        "#/portal/signin",
      );
    } else {
      expect(
        await callout.getByRole("link", { name: "Upgrade your account" }).getAttribute("href"),
      ).toBe("#/portal/account/plans");
    }
  }

  if (!capture || changed) return;
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.screenshot({
      path: `test-results/tier-access/${worker ? "worker" : "ghost"}-${viewer}-${article.visibility}-${viewport.width}.png`,
      animations: "disabled",
    });
  }
}

async function keyedContent(page: Page, key: string, tierId: string) {
  // The keyed Content API has no member context from the request's session cookie.
  for (const path of [postApi, ...articles.map(({ slug }) => postApi + "slug/" + slug + "/")]) {
    const queries: Record<string, string>[] = [
      { key, include: "tiers", formats: "html,plaintext" },
      { key, fields: "slug,html,plaintext,excerpt" },
    ];
    for (const params of queries) {
      const response = await page.request.get(path, { params });
      const { posts } = await json(response, 200, "Read keyed Content API " + path);
      const raw = await response.text();
      for (const article of articles) {
        checkRaw(raw, article, false, path + " JSON");
        if (path !== postApi && !path.endsWith(article.slug + "/")) continue;
        const post = posts.find(({ slug }: { slug: string }) => slug === article.slug);
        assert(post, "Expected the gated post in the Content API result");
        expect(post).toMatchObject({
          slug: article.slug,
          html: `<p>${article.preview}</p>`,
          plaintext: article.preview,
          excerpt: article.preview,
        });
        if (params.fields) {
          expect("access" in post).toBe(false);
        } else {
          expect(post).toMatchObject({ access: false, visibility: article.visibility });
          if (article.visibility === "tiers")
            expect(post.tiers.map(({ id }: { id: string }) => id)).toEqual([tierId]);
        }
        expect("lexical" in post || "mobiledoc" in post).toBe(false);
      }
    }
  }
}

test("Selected and paid audiences get the right Source body as complimentary tiers change", async () => {
  await withMemberPublication(
    async ({ page: staff, read, mailUrl, password, owner, openViewer }) => {
      const login = await staff.request.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(login.status()).toBe(201);

      const tierIds: string[] = [];
      for (const tier of tiers) {
        const created = await staff.request.post(admin + "tiers/", {
          data: { tiers: [{ ...tier, currency: "usd" }] },
        });
        const [saved] = (await json(created, 201, "Create a paid tier")).tiers;
        assert(saved.id, "Expected a generated tier ID");
        tierIds.push(saved.id);
        const readTier = await staff.request.get(admin + "tiers/" + saved.id + "/");
        const [reopened] = (await json(readTier, 200, "Reopen the paid tier")).tiers;
        for (const copy of [saved, reopened]) {
          expect(copy).toMatchObject({ ...tier, id: saved.id, type: "paid", currency: "USD" });
        }
      }
      const [harbor, channel] = tierIds;
      expect(harbor).not.toBe(channel);
      const directory = await json(
        await staff.request.get(admin + "tiers/?limit=1&page=2"),
        200,
        "Browse all tiers",
      );
      expect(directory.meta.pagination).toMatchObject({ page: 1, pages: 1, total: 4, limit: 4 });
      expect(directory.tiers).toHaveLength(4);
      for (const article of articles) await publish(staff, article, harbor);

      const anonymous = await openViewer();
      const home = await anonymous.goto("/");
      const key = (await home?.text())?.match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key, "Expected a Content API key");

      const members: {
        label: string;
        member: { id: string; email: string };
        uuid: string;
        page: Page;
        tier?: string;
      }[] = [];
      for (const [index, viewer] of viewers.entries()) {
        const response = await staff.request.post(admin + "members/", {
          data: { members: [{ email: viewer.email, name: viewer.label, newsletters: [] }] },
        });
        const [saved] = (await json(response, 201, "Create a free member")).members;
        assert(typeof saved.uuid === "string" && saved.uuid.length > 0, "Expected a member UUID");
        const member = { id: saved.id, email: viewer.email };
        checkMember(saved, undefined, "New Admin API member");
        const tier = tierIds[index - 1];
        if (tier) await setTier(staff, member, tier);

        const page = await openViewer();
        await page.goto("/");
        await requestLink(page, "signin", viewer.email);
        await followLink(page, mailUrl, "signin", index + 1, viewer.email);
        members.push({ label: viewer.label, member, uuid: saved.uuid, page, tier });
      }

      const entitlements = entitlementChecks();
      async function checkAccess(stage: string) {
        await entitlements(anonymous, stage + " guest");
        await entitlements(staff, stage + " owner");
        const me = await json(await staff.request.get(admin + "users/me/"), 200, "Owner retained");
        expect(me.users).toMatchObject([{ id: owner.id, email: fixture.email }]);
        const directory = await json(
          await staff.request.get(admin + "members/?include=tiers"),
          200,
          "List the three readers after " + stage,
        );
        expect(directory.members).toHaveLength(members.length);
        for (const { page, member, uuid, label, tier } of members) {
          const source = stage + " " + label;
          const { email, id } = member;
          await entitlements(page, source, { email, uuid, tier });
          expect((await page.request.get(admin + "users/me/")).status(), source).toBe(403);
          const account = await json(await page.request.get("/members/api/member/"), 200, source);
          expect(account, source).toMatchObject({ email, uuid, paid: !!tier });
          checkMember(account, tier, source + " profile");
          const listed = directory.members.find((row: { id: string }) => row.id === id);
          expect(listed, source).toMatchObject({ email, uuid, comped: !!tier });
          expect(
            listed.tiers.map(({ id }: { id: string }) => id),
            source,
          ).toEqual(tier ? [tier] : []);
          checkMember(listed, tier, source + " Admin");
        }
      }

      await checkAccess("initial");
      for (const article of articles) {
        await sourceArticle(anonymous, article, false, "anonymous", true);
        await sourceArticle(anonymous, article, false, "anonymous", false);
      }
      await keyedContent(anonymous, key, harbor);
      for (const member of members) {
        await sourceArticle(member.page, articles[0], member.tier === harbor, member.label, true);
        await sourceArticle(member.page, articles[1], !!member.tier, member.label, true);
        await keyedContent(member.page, key, harbor);
      }

      const [free, matching] = members;
      await sourceArticle(matching.page, articles[0], true, matching.label, false);
      await sourceArticle(matching.page, articles[1], true, matching.label, false);
      await warmAnonymous(read, key);

      async function changeTier(
        reader: (typeof members)[number],
        tier: string | undefined,
        stage: string,
      ) {
        await setTier(staff, reader.member, tier);
        reader.tier = tier;
        await checkAccess(stage);
      }

      // Two readers briefly share a tier. Removing one must not affect the other.
      for (const [tier, stage] of [
        [harbor, "shared"],
        [undefined, "removed"],
      ] as const) {
        await changeTier(free, tier, stage);
        await sourceArticle(free.page, articles[0], !!tier, stage, false);
        await sourceArticle(matching.page, articles[0], true, "matching", false);
        await warmAnonymous(read, key);
        await keyedContent(free.page, key, harbor);
      }

      // Reuse the original cookies and URLs through a switch, a revocation and a grant.
      for (const [member, tier, label] of [
        [matching, channel, "switched"],
        [matching, undefined, "revoked"],
        [free, harbor, "granted"],
      ] as const) {
        await changeTier(member, tier, label);

        for (const article of articles) {
          const allowed = article.visibility === "tiers" ? tier === harbor : !!tier;
          await sourceArticle(member.page, article, allowed, label, true);
          await sourceArticle(anonymous, article, false, "anonymous", false);
          await sourceArticle(member.page, article, allowed, label, false);

          const path = "/" + article.slug + "/";
          const cookies = await member.page.context().cookies(member.page.url());
          const cookie = cookies.map(({ name, value }) => name + "=" + value).join("; ");
          const personalized = await read(path, { cookie });
          expect(personalized.status).toBe(200);
          checkRaw(await personalized.text(), article, allowed, label + " second reader HTML");
          if (worker) expect(personalized.headers.get("x-ghostflare-cache")).toBe("BYPASS");
        }
        await warmAnonymous(read, key);
        await keyedContent(member.page, key, harbor);
        await keyedContent(anonymous, key, harbor);
      }
      if (worker) {
        await sourceArticle(matching.page, articles[0], false, "revoked", false);
        await matching.page.getByRole("link", { name: "Upgrade your account" }).click();
        await matching.page.getByTestId("no-plans-available-notification-text").waitFor();
        // A malformed temporary grant must never create permanent access.
        for (const extra of [{ expiry_at: "2028-01-01T00:00:00Z" }, { expires_at: "invalid" }]) {
          const result = await staff.request.put(admin + "members/" + matching.member.id + "/", {
            data: { members: [{ tiers: [{ id: harbor, ...extra }] }] },
          });
          expect(result.status()).toBe(422);
        }
        await sourceArticle(matching.page, articles[0], false, "revoked", false);
      }
    },
    { secondReader: true, complimentaryTiers: true },
  );
});

test("An access edit withdraws the full article from warm pages, metadata and API projections", async () => {
  await withMemberPublication(
    async ({ page, read, password, openViewer }) => {
      expect(
        (
          await page.request.post(admin + "session/", {
            data: { username: fixture.email, password },
          })
        ).status(),
      ).toBe(201);
      const [tier] = (
        await json(
          await page.request.post(admin + "tiers/", {
            data: { tiers: [{ ...tiers[0], currency: "usd" }] },
          }),
          201,
          "Create the selected audience",
        )
      ).tiers;
      const { title, slug, secret, preview } = articles[0];
      const [draft] = (
        await json(
          await page.request.post(admin + "posts/", {
            data: { posts: [{ title, lexical: lexicalWithPaywall(articles[0]) }] },
          }),
          201,
          "Save draft",
        )
      ).posts;
      const path = admin + "posts/" + draft.id + "/";
      const edit = async (updated_at: string, fields: object) => {
        const result = await page.request.put(path, {
          data: { posts: [{ updated_at, ...fields }] },
        });
        return (await json(result, 200, "Edit audience")).posts[0];
      };
      const live = await edit(draft.updated_at, { status: "published" });
      const reader = await openViewer();
      const key = (await (await reader.request.get("/")).text()).match(
        /data-key="([a-f0-9]+)"/,
      )?.[1];
      assert(key);
      const url = "/" + slug + "/";
      const params = new URLSearchParams({ key, formats: "html,plaintext", include: "tiers" });
      const paths = [
        "/",
        url,
        postApi + "?" + params,
        postApi + "slug" + url + "?" + params,
        "/rss/",
      ];
      async function check(full: boolean) {
        for (const location of paths) {
          for (const warmed of [false, true]) {
            const response = await read(location);
            expect(response.status, location).toBe(200);
            const body = await response.text();
            expect(body.includes(preview), location + " keeps the teaser").toBe(true);
            expect(body.includes(secret), location + " full body").toBe(full);
            if (worker && warmed) expect(response.headers.get("x-ghostflare-cache")).toBe("HIT");
          }
        }
      }
      await check(true);
      await edit(live.updated_at, { visibility: "tiers", tiers: [{ id: tier.id }] });
      await check(false);
      await reader.goto(url);
      expect(await reader.locator('meta[property="og:description"]').getAttribute("content")).toBe(
        preview,
      );
      const directory = "/ghost/api/content/tiers/?key=" + key;
      const names = async () => {
        const result = await read(directory);
        expect(result.status).toBe(200);
        return JSON.parse(await result.text()).tiers.map((tier: { name: string }) => tier.name);
      };
      expect(await names()).toContain(tier.name);
      expect(await names()).toContain(tier.name);
      const rename = await page.request.put(admin + "tiers/" + tier.id + "/", {
        data: { tiers: [{ name: "Evening pass" }] },
      });
      expect(rename.status()).toBe(200);
      expect(await names()).toContain("Evening pass");
      const updated = await (await read(url)).text();
      expect(updated).toContain("Evening pass tier only");
      expect(updated).not.toContain(secret);
    },
    { port: 2490, useStructuredData: true, secondReader: true },
  );
});

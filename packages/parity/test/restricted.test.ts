import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import {
  admin,
  followLink,
  identity,
  requestLink,
  signOut,
  withMemberPublication,
  worker,
} from "../member-helpers";

const posts = admin + "posts/";
const api = "/ghost/api/content/posts/";
const articles = [
  fixture,
  {
    title: "Evening crossing",
    slug: "evening-crossing",
    body: "Evening departures resume after sunset.",
  },
];
type Article = (typeof articles)[number];

async function publishRestricted(staff: Page, article: Article) {
  const { lexical } = content(article.body);
  const created = await staff.request.post(posts, {
    data: { posts: [{ title: article.title, lexical, status: "draft", tags: ["Crossings"] }] },
  });
  expect(created.status()).toBe(201);
  const [draft] = (await created.json()).posts;
  expect(draft.status).toBe("draft");
  expect(draft.slug).toBe(article.slug);
  const published = await staff.request.put(posts + draft.id + "/?formats=html,lexical", {
    data: { posts: [{ updated_at: draft.updated_at, status: "published", visibility: "members" }] },
  });
  expect(published.status(), "Publish the saved draft for members").toBe(200);
  const [saved] = (await published.json()).posts;
  expect(saved.id).toBe(draft.id);
  expect(saved.status).toBe("published");
  expect(saved.visibility).toBe("members");
  expect(saved.html).toBe("<p>" + article.body + "</p>");
  return saved.id;
}

type CacheState = "MISS" | "HIT" | "BYPASS";
function checkCache(
  headers: Record<string, string>,
  expected: CacheState,
  path: string,
  rejected = false,
) {
  if (worker) expect(headers["x-ghostflare-cache"], path + " public cache state").toBe(expected);
  // Even a member cookie gets the anonymous representation on keyed reads.
  if (path.startsWith(api) && !rejected) {
    expect(headers["cache-control"], path).toBe("public, max-age=0");
  } else if (worker || rejected) {
    expect(headers["cache-control"], path).toContain("no-store");
  }
}

function deniedBody(raw: string, surface: string) {
  for (const article of articles) {
    // Inspect the entire payload, including metadata, comments, JSON-LD,
    // hidden elements and previews which could include only part of the text.
    const prefix = article.body.split(" ").slice(0, 3).join(" ");
    const sample = import.meta.env.MODE === "changed" ? raw + article.body : raw;
    expect(sample.includes(prefix), "Protected text in " + surface).toBe(false);
  }
}

async function sourcePage(page: Page, article: Article, state: CacheState) {
  const allowed = state === "BYPASS";
  for (const path of ["/", "/tag/crossings/", "/author/test/", "/" + article.slug + "/"]) {
    const response = await page.goto(path, { waitUntil: "domcontentloaded" });
    assert(response);
    expect(response.status(), path).toBe(200);
    checkCache(response.headers(), state, path);
    const raw = await response.text();
    if (allowed) expect(raw.includes(article.body), "Free member reads " + path).toBe(true);
    else {
      deniedBody(raw, path + " HTML");
      deniedBody(await page.content(), path + " browser DOM");
    }
    if (path === "/" || path === "/tag/crossings/" || path === "/author/test/") {
      const card = page.locator(".gh-card").filter({ hasText: article.title });
      expect(await card.count()).toBe(1);
      expect(await card.locator(".gh-card-excerpt").allTextContents()).toEqual(
        allowed ? [article.body] : [],
      );
      continue;
    }
    expect(
      await page.getByRole("heading", { level: 1, name: article.title, exact: true }).isVisible(),
    ).toBe(true);
    const section = page.locator(".gh-content");
    const cta = section.locator(".gh-post-upgrade-cta");
    expect(await cta.count()).toBe(allowed ? 0 : 1);
    if (allowed) {
      expect(raw.includes("<p>" + article.body + "</p>")).toBe(true);
      expect((await section.innerText()).trim()).toBe(article.body);
    } else {
      expect(await cta.isVisible()).toBe(true);
      expect((await section.innerText()).replace(/\s+/g, " ").trim()).toBe(
        "This post is for subscribers only Subscribe now Already have an account? Sign in",
      );
      expect(await cta.getByRole("link", { name: "Subscribe now" }).getAttribute("href")).toBe(
        "#/portal/signup",
      );
      expect(await cta.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe(
        "#/portal/signin",
      );
    }
  }
}

// The keyed Content API never reads a member's browser cookie. The identity
// token from /members/api/session/ has a different audience from that expected
// by ghost/core/server/auth/members/index.ts and is rejected on this release.
async function keyedContent(page: Page, article: Article, key: string, state: CacheState) {
  for (const path of [api, api + "slug/" + article.slug + "/"]) {
    for (const params of [
      { key },
      { key, formats: "html,plaintext" },
      { key, fields: "title,url,html,plaintext,access,excerpt" },
      { key, fields: "title,html,plaintext,excerpt" },
    ] as Record<string, string>[]) {
      const response = await page.request.get(path, { params });
      expect(response.status(), path).toBe(200);
      checkCache(response.headers(), state, path);
      deniedBody(await response.text(), path + " JSON");
      const rows = (await response.json()).posts;
      const post = rows.find((row: { title: string }) => row.title === article.title);
      assert(post, "Expected the restricted post in the API result");
      if (params.fields && !params.fields.split(",").includes("access")) {
        expect("access" in post).toBe(false);
      } else {
        expect(post.access).toBe(false);
      }
      expect(post.html).toBe("");
      expect(post.excerpt).toBe("");
      if (!params.fields) {
        expect(post.visibility).toBe("members");
        expect(post.custom_excerpt).toBeNull();
      }
      if (params.formats || params.fields) expect(post.plaintext).toBe("");
      else expect(post.plaintext).toBeUndefined();
      expect("lexical" in post || "mobiledoc" in post).toBe(false);
    }
  }
}

async function rejectedIdentity(page: Page, key: string, token: string) {
  for (const path of [api, api + "slug/" + fixture.slug + "/"]) {
    let response;
    try {
      response = await page.request.get(path, {
        params: { key },
        headers: { Authorization: "GhostMembers " + token },
      });
    } catch {
      throw new Error("Member identity request failed");
    }
    expect(response.status()).toBe(401);
    checkCache(response.headers(), "BYPASS", path, true);
    deniedBody(await response.text(), path + " token rejection");
    const { type, code, message } = (await response.json()).errors[0];
    expect({ type, code, message }).toEqual({
      type: "UnauthorizedError",
      code: "invalid_token",
      message: "You are not authorised to make this request.",
    });
  }
}

async function warmPublicCache(page: Page, article: Article, key: string) {
  // Fill the old public revision and prove that it actually contained the
  // paragraph before the editor restricts this post again.
  for (const path of [
    "/",
    "/tag/crossings/",
    "/author/test/",
    "/" + article.slug + "/",
    api,
    api + "slug/" + article.slug + "/",
  ]) {
    for (const state of ["MISS", "HIT"] as const) {
      const response = await page.request.get(path, {
        params: path.startsWith(api) ? { key } : {},
      });
      expect(response.status()).toBe(200);
      checkCache(response.headers(), state, path);
      const raw = await response.text();
      expect(raw.includes(article.body), path + " public paragraph").toBe(true);
      expect(raw.includes(fixture.body), path + " other post remains restricted").toBe(false);
    }
  }
}

async function editorAccess(staff: Page, id: string, anonymous: Page, key: string) {
  await staff.goto("/ghost/#/editor/post/" + id + "/");
  await staff.getByRole("button", { name: "Post settings" }).click();
  const access = staff.getByLabel("Post access");
  expect(await access.inputValue()).toBe("members");
  for (const value of ["public", "members"]) {
    const [put] = await Promise.all([
      staff.waitForResponse(
        (response) =>
          response.request().method() === "PUT" &&
          new URL(response.url()).pathname === posts + id + "/" &&
          response.request().postDataJSON()?.posts?.[0]?.visibility === value,
      ),
      access.selectOption(value),
    ]);
    expect(put.status()).toBe(200);
    expect((await put.json()).posts[0].visibility).toBe(value);
    if (value === "public") await warmPublicCache(anonymous, articles[1], key);
  }
  await staff.reload();
  await staff.getByRole("button", { name: "Post settings", expanded: true }).waitFor();
  expect(await access.inputValue()).toBe("members");
}

test("Members-only paragraphs stay out of anonymous pages and keyed Content API responses", async () => {
  await withMemberPublication(async ({ page: member, mailUrl, password, openViewer }) => {
    const staff = await openViewer();
    const anonymous = await openViewer();
    const login = await staff.request.post(admin + "session/", {
      data: { username: fixture.email, password },
    });
    expect(login.status()).toBe(201);
    const home = await member.goto("/");
    const key = (await home?.text())?.match(/data-key="([a-f0-9]+)"/)?.[1];
    assert(key, "Expected a Content API key");
    await requestLink(member, "signup");
    await followLink(member, mailUrl, "signup", 1);
    await identity(member, true);
    const token = await (await member.request.get("/members/api/session/")).text();

    // Each publish creates a new cache revision. Repeat both identities,
    // once with an anonymous fill first, then starting with a member.
    let latest = "";
    for (const [index, article] of articles.entries()) {
      latest = await publishRestricted(staff, article);
      const order =
        index === 0
          ? [anonymous, anonymous, member, member, anonymous]
          : [member, member, anonymous, anonymous, member];
      let warm = false;
      for (const reader of order) {
        const state = reader === member ? "BYPASS" : warm ? "HIT" : "MISS";
        await sourcePage(reader, article, state);
        await keyedContent(reader, article, key, state);
        if (reader === anonymous) warm = true;
      }
    }
    await rejectedIdentity(anonymous, key, token);
    await rejectedIdentity(member, key, token);
    await signOut(member);
    await sourcePage(member, articles[1], "HIT");
    await keyedContent(member, articles[1], key, "HIT");

    if (worker) {
      await editorAccess(staff, latest, anonymous, key);
      await sourcePage(anonymous, articles[1], "MISS");
      await keyedContent(anonymous, articles[1], key, "MISS");
    }
  });
});

import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, followLink, requestLink, withMemberPublication, worker } from "../member-helpers";
import { createPreviewTiers, json, viewports } from "../newsletter-editor-helpers";
import { singlePostFixture } from "../publication";

const changed = import.meta.env.MODE === "changed";
const title = "Harbor timetable";
const intro = "The tide turns at noon.";
const protectedText = "Cormorant sails from pier seven.";
const audiences = [
  ["free", "free", false],
  ["visitor", "anonymous", false],
  ["paid", "paid", true],
  ["harbor", "paid&member_tier=harbor-pass", true],
  ["channel", "paid&member_tier=channel-pass", false],
] as const;
const related = [
  ["members", "Crew notices", "Sundial crews meet at dawn."],
  ["paid", "Pilot notices", "Mayflower pilots meet at dusk."],
  ["tiers", "Berth notices", "Kingfisher has a reserved berth."],
] as const;

type Reader = "guest" | "free" | "comped";
const upgrade = [["Upgrade your account", "#/portal/account/plans", "account/plans"]];
const subscribe = [
  ["Subscribe now", "#/portal/signup", "signup"],
  ["Sign in", "#/portal/signin", "signin"],
];

async function inspectPreview(
  page: Page,
  url: string,
  full: boolean,
  reader: Reader,
  scene: string,
  capture: boolean,
) {
  const response = await page.goto(url, { waitUntil: "domcontentloaded" });
  assert(response);
  expect(response.status(), scene).toBe(200);
  expect(response.request().redirectedFrom() === null, scene).toBe(true);
  const headers = response.headers();
  expect(headers["cache-control"], scene).toContain("no-store");
  expect(headers["cache-control"], scene).toContain(
    worker || reader !== "guest" ? "private" : "max-age=0",
  );
  if (worker) expect(headers["x-ghostflare-cache"]).toBeUndefined();
  const raw = await response.text();
  const dom = await page.content();
  const checkText = (text: string, visible: boolean) => {
    const needle = visible ? text : text.split(" ")[0];
    expect(raw.includes(needle), scene + " HTML " + needle).toBe(visible);
    expect(dom.includes(needle), scene + " DOM " + needle).toBe(visible);
  };
  checkText(intro, true);
  checkText(protectedText, full);
  expect(await page.getByRole("heading", { level: 1, name: title, exact: true }).isVisible()).toBe(
    true,
  );
  const article = page.locator(".gh-content");
  expect(await article.getByText(intro, { exact: true }).isVisible()).toBe(true);
  expect(await article.getByText(protectedText, { exact: true }).isVisible(), scene).toBe(full);
  const prompt = article.locator(".gh-post-upgrade-cta");
  expect(await prompt.count(), scene).toBe(full ? 0 : 1);
  if (!full) {
    const name = "This post is for subscribers on the Harbor Pass tier only";
    expect(await prompt.getByRole("heading", { name, exact: true }).isVisible(), scene).toBe(true);
    const actions = prompt.getByRole("link");
    for (const link of await actions.all()) expect(await link.isVisible(), scene).toBe(true);
    const links = await actions.evaluateAll((anchors) =>
      anchors.map((a) => [
        a.textContent?.trim(),
        a.getAttribute("href"),
        a.getAttribute("data-portal"),
      ]),
    );
    if (changed && scene === "before-guest-free") links[0][1] = "#/portal/account/plans";
    expect(links, scene + " reader actions").toEqual(reader === "guest" ? subscribe : upgrade);
    expect((await prompt.innerText()).includes("Already have an account?"), scene).toBe(
      reader === "guest",
    );
  }

  // Source's related query includes authors but omits the tiers relation.
  // Even a Harbor Pass holder gets a locked card for a selected-tier post.
  const cards = page.locator(".gh-feed .gh-card");
  expect(await cards.count(), scene).toBe(related.length);
  for (const [visibility, name, text] of related) {
    const allowed =
      visibility === "members" ? reader !== "guest" : visibility === "paid" && reader === "comped";
    checkText(text, allowed);
    const card = cards.filter({ hasText: name });
    expect(await card.isVisible(), scene + " " + name).toBe(true);
    expect(await card.locator(".gh-card-meta svg").count(), scene + " " + name).toBe(
      allowed ? 0 : 1,
    );
    expect(await card.getByText(text, { exact: true }).isVisible(), scene + " " + name).toBe(
      allowed,
    );
  }
  if (capture && !changed) {
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.screenshot({
      path: `test-results/preview-readers/${worker ? "worker" : "ghost"}-${scene}-${page.viewportSize()?.width}.png`,
      fullPage: true,
      animations: "disabled",
    });
  }
}

test(
  "Shared draft controls and related posts follow the reader across a grant and revocation",
  { timeout: 150_000 },
  async () => {
    await withMemberPublication(
      async ({ page, password, openViewer, mailUrl, read, origin }) => {
        const api = page.request;
        const login = await api.post(admin + "session/", {
          data: { username: fixture.email, password },
        });
        expect(login.status()).toBe(201);
        await singlePostFixture(api, origin);
        const [harbor] = await createPreviewTiers(api);
        const tiers = [{ id: harbor }];
        const posts = admin + "posts/";
        for (const [visibility, name, text] of related) {
          const post = {
            title: name,
            lexical: content(text).lexical,
            status: "published",
            visibility,
            ...(visibility === "tiers" && { tiers }),
          };
          const saved = await json(await api.post(posts, { data: { posts: [post] } }), 201);
          expect(saved.posts[0]).toMatchObject({ title: name, status: post.status, visibility });
        }
        const { root } = JSON.parse(content(intro).lexical);
        root.children.push(
          { type: "paywall", version: 1 },
          ...JSON.parse(content(protectedText).lexical).root.children,
        );
        const input = { title, lexical: JSON.stringify({ root }), visibility: "tiers", tiers };
        const [draft] = (await json(await api.post(posts, { data: { posts: [input] } }), 201))
          .posts;
        const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
        assert(key);
        async function checkDraft() {
          const [saved] = (await json(await api.get(posts + draft.id + "/?include=tiers"))).posts;
          expect(saved).toMatchObject({
            id: draft.id,
            title,
            slug: draft.slug,
            updated_at: draft.updated_at,
            status: "draft",
            visibility: "tiers",
            tiers,
          });
          expect(JSON.parse(saved.lexical)).toEqual({ root });
          const slug = "/" + draft.slug + "/";
          for (const path of [slug, "/ghost/api/content/posts/slug" + slug + "?key=" + key]) {
            const response = await read(path);
            expect(response.status).toBe(404);
            const html = await response.text();
            for (const text of [title, intro, protectedText])
              expect(html.includes(text)).toBe(false);
          }
        }
        await checkDraft();
        const guest = await openViewer();
        async function signIn(email: string, count: number) {
          const created = await json(
            await api.post(admin + "members/", {
              data: { members: [{ email, newsletters: [] }] },
            }),
            201,
          );
          const member = created.members[0];
          const viewer = await openViewer();
          await viewer.goto("/");
          await requestLink(viewer, "signin", email);
          await followLink(viewer, mailUrl, "signin", count, email);
          return {
            viewer,
            async grant(active: boolean) {
              const updated = await json(
                await api.put(admin + "members/" + member.id + "/", {
                  data: { members: [{ email, tiers: active ? tiers : [] }] },
                }),
              );
              expect(updated.members[0]).toMatchObject({
                email,
                comped: active,
                tiers: active ? tiers : [],
              });
            },
            async check(paid: boolean) {
              const account = await json(await viewer.request.get("/members/api/member/"));
              expect(account).toMatchObject({ email, paid, status: paid ? "comped" : "free" });
            },
          };
        }
        const changing = await signIn("pilot@example.test", 1);
        const steady = await signIn("skipper@example.test", 2);
        await steady.grant(true);
        for (const stage of ["before", "granted", "revoked"]) {
          const paid = stage === "granted";
          if (stage !== "before") await changing.grant(paid);
          await changing.check(paid);
          await steady.check(true);
          expect((await guest.request.get("/members/api/member/")).status()).toBe(204);
          const readers = [
            [guest, "guest", "guest"],
            [changing.viewer, "changing", paid ? "comped" : "free"],
            [steady.viewer, "steady", "comped"],
          ] as const;
          for (const size of viewports) {
            for (const [viewer] of readers) await viewer.setViewportSize(size);
            for (const [choice, query, full] of audiences) {
              const path = "/p/" + draft.uuid + "/?member_status=" + query;
              for (const [viewer, who, reader] of paid ? [...readers].reverse() : readers) {
                const capture =
                  (stage === "before" &&
                    who === "guest" &&
                    ["free", "channel", "paid"].includes(choice)) ||
                  (who === "changing" && choice === "visitor") ||
                  (paid &&
                    ((who === "steady" && choice === "free") ||
                      (who === "changing" && choice === "harbor")));
                await inspectPreview(
                  viewer,
                  path,
                  full,
                  reader,
                  [stage, who, choice].join("-"),
                  capture,
                );
              }
            }
            await checkDraft();
          }
        }
      },
      { port: 37810, complimentaryTiers: true, secondReader: true },
    );
  },
);

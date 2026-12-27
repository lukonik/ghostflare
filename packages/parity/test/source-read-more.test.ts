import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import {
  frame,
  loadLocalComments,
  readerEmail,
  readerName,
  setMode,
  signInReader,
  staffLogin,
  thread,
} from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { createPreviewTiers, json, viewports } from "../newsletter-editor-helpers";
import { singlePostFixture } from "../publication";
import { createResponsiveImage } from "../responsive-fixture";

const changed = import.meta.env.MODE === "changed";
const intro = "The tide turns at noon.";
const last = "Cormorant sails from pier seven.";
const related = [
  ["public", "Ferry service", "Crossings resume on Tuesday."],
  ["members", "Crew notices", "Sundial crews meet at dawn."],
  ["paid", "Pilot notices", "Mayflower pilots meet at dusk."],
  ["tiers", "Berth notices", "Kingfisher has a reserved berth."],
] as const;
const alt = "A ferry at dawn";

const modes = ["off", "all", "paid"] as const;
type Scene = "full" | "restricted" | "local" | "tiers" | "public" | "blocked";

async function checkLayout(
  page: Page,
  path: string,
  mode: (typeof modes)[number],
  member: boolean,
  full: boolean,
  label: Scene,
) {
  const draft = path.startsWith("/p/");
  const scene = [label, mode, member ? "member" : "guest", page.viewportSize()?.width].join("-");
  const response = await page.goto(path);
  assert(response);
  expect(response.status(), scene).toBe(200);
  if (draft) {
    expect(response.headers()["cache-control"]).toContain("no-store");
    if (worker) expect(await page.locator("script, [data-post-id]").count()).toBe(0);
  }
  const raw = await response.text();
  const article = page.locator(".gh-content");
  const prompt = article.locator(".gh-post-upgrade-cta");
  expect(await article.getByText(intro, { exact: true }).isVisible()).toBe(true);
  expect(await article.getByText(last, { exact: true }).isVisible(), scene).toBe(full);
  expect(raw.includes("Cormorant"), scene).toBe(full);
  expect(await prompt.count(), scene).toBe(full ? 0 : 1);
  if (!full) {
    expect(await prompt.getByRole("link").allTextContents()).toEqual(
      member ? ["Upgrade your account"] : ["Subscribe now", "Sign in"],
    );
  }
  const cards = page.locator(".gh-feed .gh-card");
  expect(await cards.count(), scene).toBe(related.length);
  for (const [i, [visibility, name, text]] of related.entries()) {
    const card = cards.nth(i);
    const allowed = visibility === "public" || (member && visibility !== "tiers");
    expect(await card.getByText(name, { exact: true }).isVisible(), scene + " " + name).toBe(true);
    expect(await card.locator(".gh-card-meta svg").count()).toBe(allowed ? 0 : 1);
    expect(await card.getByText(text, { exact: true }).isVisible()).toBe(allowed);
    expect(raw.includes(text.split(" ")[0])).toBe(allowed);
  }
  const image = cards.first().getByAltText(alt);
  await image.scrollIntoViewIfNeeded();
  await image.evaluate((img: HTMLImageElement) => img.decode());
  const heading = page.getByRole("heading", { name: /^Read more$/i });
  expect(await heading.isVisible(), scene).toBe(true);
  const enabled = mode !== "off" && full;
  // Ghost ships a script even if the browser blocks the CDN. The Worker
  // bundles the live discussion locally and keeps previews script-free.
  const offered = enabled && !(worker && draft);
  const mount = worker ? "#comments" : "script[data-ghost-comments]";
  const policy = worker ? "data-comments-mode" : "data-comments-enabled";
  expect(await page.locator(mount).count(), scene).toBe(offered ? 1 : 0);
  if (offered) expect(await page.locator(mount).getAttribute(policy), scene).toBe(mode);
  const localApp = label === "local" || label === "tiers" || label === "public";
  const mounted = offered && (worker || localApp);
  if (mounted) {
    await thread(page)
      .getByTestId(member ? "main-form" : "cta-box")
      .waitFor();
  }
  expect(await page.locator(worker ? "#comments" : frame).count(), scene).toBe(mounted ? 1 : 0);
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo(0, 0);
  });
  const end = await (full ? article.getByText(last, { exact: true }) : prompt).boundingBox();
  const title = await heading.boundingBox();
  assert(end && title);
  const bottom = end.y + end.height;
  const gap = title.y - bottom;
  const widget = mounted ? await page.locator(".gh-comments").boundingBox() : null;
  if (mounted) {
    assert(widget && widget.height > 0);
    expect.soft(widget.y - bottom, scene + " before discussion").toBeCloseTo(48);
    expect.soft(title.y - widget.y - widget.height, scene + " after discussion").toBeCloseTo(120);
  }
  const observed = changed && scene === "full-all-guest-1280" ? gap - 48 : gap;
  expect
    .soft(observed - (widget?.height ?? 0), scene + " Read more spacing")
    .toBeCloseTo(enabled ? 168 : 120);
  if (mounted) console.log(scene, { gap, discussion: widget?.height });
  if (!changed && mode !== "paid") {
    await page.screenshot({
      path: `test-results/read-more/${worker ? "worker" : "ghost"}-${scene}.png`,
      fullPage: true,
      animations: "disabled",
    });
  }
}

test(
  "Source positions Read more after the article, prompt or discussion",
  { timeout: 150_000 },
  async () => {
    await withMemberPublication(
      async ({ page, origin, password, openViewer, mailUrl }) => {
        const api = page.request;
        await staffLogin(page, fixture.email, password);
        await singlePostFixture(api, origin);
        const [harbor] = await createPreviewTiers(api);
        const tiers = [{ id: harbor }];
        const file = await createResponsiveImage(page);
        const uploaded = await json(
          await api.post(admin + "images/upload/", { multipart: { file } }),
          201,
        );
        const posts = admin + "posts/";
        for (const [i, [visibility, title, text]] of related.entries()) {
          const input = {
            title,
            visibility,
            status: "published",
            lexical: content(text).lexical,
            published_at: `2026-01-${20 - i}T08:00:00.000Z`,
            ...(visibility === "tiers" && { tiers }),
            ...(visibility === "public" && {
              feature_image: uploaded.images[0].url,
              feature_image_alt: alt,
            }),
          };
          await json(await api.post(posts, { data: { posts: [input] } }), 201);
        }
        const { root } = JSON.parse(content(intro).lexical);
        root.children.push(
          { type: "paywall", version: 1 },
          ...JSON.parse(content(last).lexical).root.children,
        );
        const input = {
          title: "Harbor timetable",
          visibility: "tiers",
          tiers,
          lexical: JSON.stringify({ root }),
        };
        const [draft] = (await json(await api.post(posts, { data: { posts: [input] } }), 201))
          .posts;
        const guest = await openViewer();
        const reader = await openViewer();
        const id = await signInReader(reader, page, mailUrl, readerEmail, readerName, 1);
        const granted = await json(
          await api.put(admin + "members/" + id + "/", {
            data: { members: [{ email: readerEmail, tiers }] },
          }),
        );
        expect(granted.members[0].comped).toBe(true);
        const preview = "/p/" + draft.uuid + "/?member_status=";
        const path = "/" + draft.slug + "/";
        const viewers = [
          [guest, false],
          [reader, true],
        ] as const;
        for (const mode of modes) {
          await setMode(page, mode);
          for (const size of viewports) {
            for (const [viewer, member] of viewers) {
              await viewer.setViewportSize(size);
              await checkLayout(viewer, preview + "paid", mode, member, true, "full");
              await checkLayout(viewer, preview + "free", mode, member, false, "restricted");
            }
          }
        }
        for (const [viewer] of viewers) await loadLocalComments(viewer);
        await setMode(page, "all");
        for (const size of viewports) {
          for (const [viewer, member] of viewers) {
            await viewer.setViewportSize(size);
            await checkLayout(viewer, preview + "paid", "all", member, true, "local");
          }
        }
        const edit = posts + draft.id + "/";
        const saved = (await json(await api.get(edit))).posts[0];
        expect(saved).toMatchObject({
          status: "draft",
          updated_at: draft.updated_at,
          lexical: draft.lexical,
        });
        expect((await guest.request.get(path)).status()).toBe(404);
        const live = await json(
          await api.put(edit, {
            data: { posts: [{ updated_at: draft.updated_at, status: "published" }] },
          }),
        );
        expect(live.posts[0]).toMatchObject({ status: "published", visibility: "tiers" });
        for (const visibility of ["tiers", "public"] as const) {
          if (visibility === "public") {
            const updated = await json(
              await api.put(edit, {
                data: { posts: [{ updated_at: live.posts[0].updated_at, visibility }] },
              }),
            );
            expect(updated.posts[0]).toMatchObject({ status: "published", visibility });
          }
          for (const mode of modes) {
            await setMode(page, mode);
            for (const size of viewports) {
              for (const [viewer, member] of viewers) {
                await viewer.setViewportSize(size);
                await checkLayout(
                  viewer,
                  path,
                  mode,
                  member,
                  member || visibility === "public",
                  visibility,
                );
              }
            }
          }
        }
        // Reproduce the external asset policy of the earlier public article captures.
        await setMode(page, "all");
        const blocked = await openViewer();
        for (const size of viewports) {
          await blocked.setViewportSize(size);
          await checkLayout(blocked, path, "all", false, true, "blocked");
        }
      },
      { port: 37820, complimentaryTiers: true },
    );
  },
);

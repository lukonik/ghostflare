import { randomUUID } from "node:crypto";
import type { APIResponse, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import {
  admin,
  followLink,
  identity,
  type MailPublication,
  requestLink,
  withMemberPublication,
  worker,
} from "../member-helpers";
import { singlePostFixture } from "../publication";

const changed = import.meta.env.MODE === "changed";
const day = "2026-11-18";
const now = new Date(day + "T18:00:00Z");
const period = { date_from: "2026-10-20", date_to: day, timezone: "UTC" };
const thisWeek = { ...period, date_from: "2026-11-12" };
const empty = { ...period, date_from: "2026-10-11", date_to: "2026-10-14" };
const web = "/ghost/#/analytics/web";
const overview = "/ghost/#/analytics";
const tokenPath = admin + "tinybird/token/";

interface Post {
  id: string;
  uuid: string;
  title: string;
  slug: string;
  url: string;
}

async function checked(response: APIResponse, status = 200) {
  expect(response.status(), new URL(response.url()).pathname).toBe(status);
  return response.json();
}

async function signIn(page: Page, email: string, password: string) {
  const login = await page.request.post(admin + "session/", {
    data: { username: email, password },
  });
  expect(login.status(), "Staff session").toBe(201);
  // The pinned Admin frontend waits on this preload while bootstrapping.
  await page.route("https://fonts.bunny.net/css?**", (route) =>
    route.fulfill({ contentType: "text/css", body: "" }),
  );
  await page.clock.setFixedTime(now);
}

async function publish(
  page: Page,
  title: string,
  slug: string,
  resource = "posts",
  publishedAt = "2026-09-30T12:00:00Z",
) {
  const created = await checked(
    await page.request.post(admin + resource + "/", {
      data: {
        [resource]: [
          {
            title,
            slug,
            lexical: content(fixture.body).lexical,
            status: "published",
            published_at: publishedAt,
          },
        ],
      },
    }),
    201,
  );
  return created[resource][0] as Post;
}

function postWeb(post: Post) {
  return `/ghost/#/posts/analytics/${post.id}/web`;
}

interface ProviderState {
  hits: { timestamp: string; path: string; site: string; post: string; type: string }[];
  reads: { pipe: string; params: Record<string, string>; status: number }[];
}

async function providerState(origin: string): Promise<ProviderState> {
  const response = await fetch(origin + "/fixture");
  expect(response.status).toBe(200);
  return response.json();
}

async function configureProvider(origin: string, mode?: "failing" | "changed") {
  const response = await fetch(origin + "/fixture" + (mode ? "?" + mode : ""), { method: "POST" });
  expect(response.status).toBe(200);
}

async function replay(page: Page, visit: string, paths: string[]) {
  await page.addInitScript("window.__GHOST_SYNTHETIC_MONITORING__ = true");
  await page.clock.setFixedTime(new Date(visit));
  for (const path of paths) {
    // Observe traffic after each public navigation, before leaving the document again.
    const event = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/v0/events" && response.request().method() === "POST",
    );
    const [loaded, recorded] = await Promise.all([page.goto(path), event]);
    expect(loaded?.status(), `Public page ${path}`).toBe(200);
    expect(recorded.status(), `Tracker event for ${path}`).toBe(202);
  }
}

async function capture(page: Page, scene: string) {
  await page.screenshot({
    path: `test-results/publication-analytics/${worker ? "worker" : "ghost"}-${scene}.png`,
    animations: "disabled",
  });
}

async function selectRange(page: Page, range: string) {
  await page.getByRole("combobox", { name: "Date range" }).click();
  await page.getByRole("option", { name: range, exact: true }).click();
}

async function webMetrics(page: Page, visits: number, views: number) {
  for (const [name, value] of [
    ["Unique visitors", visits],
    ["Total views", views],
  ] as const) {
    const tab = page.getByRole("tab", { name: new RegExp(name) });
    await tab.waitFor();
    await expect
      .poll(async () => (await tab.innerText()).match(/\b\d+\b/)?.[0], {
        message: name,
        timeout: 5000,
      })
      .toBe(String(value));
  }
}

async function assertWebSettings(page: Page, configured: boolean) {
  const { settings }: { settings: { key: string; value: boolean }[] } = await checked(
    await page.request.get(admin + "settings/"),
  );
  for (const key of ["web_analytics_configured", "web_analytics_enabled"]) {
    expect(settings.find((setting) => setting.key === key)?.value, key).toBe(configured);
  }
}

async function contentRows(page: Page, dates: typeof period, filters: Record<string, string> = {}) {
  const result = await checked(
    await page.request.get(admin + "stats/top-content/", {
      params: { ...dates, ...filters },
    }),
  );
  return result.stats as { pathname: string; title: string; post_id?: string; visits: number }[];
}

async function invite(page: Page, viewer: Page, mailUrl: string, origin: string, role: string) {
  const { roles }: { roles: { id: string; name: string }[] } = await checked(
    await page.request.get(admin + "roles/?permissions=assign"),
  );
  const type = roles.find(({ name }) => name === role);
  assert(type, `Missing ${role} role`);
  const email = `analytics-${role.toLowerCase().replaceAll(" ", "-")}@example.test`;
  await checked(
    await page.request.post(admin + "invites/", {
      data: { invites: [{ email, role_id: type.id }] },
    }),
    201,
  );
  const messages: { to: string; invitationLink?: string }[] = await (await fetch(mailUrl)).json();
  const href = messages.find(({ to }) => to === email)?.invitationLink;
  assert(href && new URL(href).origin === origin, "Expected an isolated staff invitation");
  const token = decodeURIComponent(new URL(href).pathname.split("/")[3]);
  const password = randomUUID();
  await checked(
    await viewer.request.post(admin + "authentication/invitation/", {
      data: { invitation: [{ token, name: `Analytics ${role}`, email, password }] },
    }),
  );
  await signIn(viewer, email, password);
  const {
    users: [user],
  } = await checked(await viewer.request.get(admin + "users/me/?include=roles"));
  expect(user.roles.map(({ name }: { name: string }) => name)).toEqual([role]);
}

async function analyticsActors({
  page,
  openViewer,
  mailUrl,
  origin,
}: Pick<MailPublication, "page" | "openViewer" | "mailUrl" | "origin">) {
  const actors: [string, Page][] = [["Owner", page]];
  for (const role of ["Administrator", "Super Editor", "Editor", "Author", "Contributor"]) {
    const viewer = await openViewer({ timezoneId: "UTC" });
    await invite(page, viewer, mailUrl, origin, role);
    actors.push([role, viewer]);
  }
  actors.push(["Anonymous", await openViewer()]);
  return actors;
}

async function assertReportingAccess(
  role: string,
  viewer: Page,
  post: Post,
  provider: "working" | "failing" | "absent",
) {
  const actor = `${role} with ${provider} provider`;
  // Newsletter totals require stat.browse. The destination list has a
  // separate link.browse gate, even for staff who can read member profiles.
  const links = await viewer.request.get(admin + "links/", {
    params: { filter: "post_id:'" + post.id + "'" },
  });
  if (role === "Owner" || role === "Administrator") {
    expect((await checked(links)).links, actor).toEqual([]);
  } else {
    expect(links.status(), actor).toBe(403);
    expect((await links.json()).errors[0].type, actor).toBe("NoPermissionError");
  }
  for (const endpoint of ["newsletter-stats", "newsletter-basic-stats", "newsletter-click-stats"]) {
    const report = await viewer.request.get(admin + "stats/" + endpoint + "/");
    if (role === "Anonymous") expect(report.status(), endpoint).toBe(403);
    else expect((await checked(report)).stats, actor + " " + endpoint).toEqual([]);
  }
  const [token, content, top, counts, detail] = await Promise.all([
    viewer.request.get(tokenPath),
    viewer.request.get(admin + "stats/top-content/", { params: period }),
    viewer.request.get(admin + "stats/top-posts-views/", { params: period }),
    viewer.request.post(admin + "stats/posts-visitor-counts/", {
      data: { postUuids: [post.uuid] },
    }),
    viewer.request.get(admin + `stats/posts/${post.id}/stats/`),
  ]);
  if (["Owner", "Administrator", "Super Editor"].includes(role)) {
    const body = await checked(token);
    if (provider === "absent") expect(body.tinybird, actor).toBeNull();
    else expect(typeof body.tinybird?.token, actor).toBe("string");
  } else {
    expect(token.status(), actor).toBe(403);
    expect((await token.json()).errors[0].type, actor).toBe("NoPermissionError");
  }

  if (role === "Anonymous") {
    for (const response of [content, top, counts, detail]) {
      expect(response.status(), `${actor}: ${new URL(response.url()).pathname}`).toBe(403);
      expect((await response.json()).errors[0].type, actor).toBe("NoPermissionError");
    }
    return;
  }

  const visits = provider === "working" ? 1 : 0;
  const contentStats = (await checked(content)).stats;
  if (visits) {
    expect(contentStats[0], actor).toMatchObject({ post_id: post.id, visits });
    expect(contentStats[0]?.post_uuid === post.uuid, actor + " top-content Admin UUID").toBe(true);
  } else expect(contentStats, actor).toEqual([]);
  const { stats: ranked } = await checked(top);
  expect(
    ranked.find((row: { post_id: string }) => row.post_id === post.id),
    actor,
  ).toMatchObject({
    views: visits,
  });
  expect((await checked(counts)).stats, actor).toEqual([
    { data: { visitor_counts: visits ? { [post.uuid]: visits } : {} } },
  ]);
  expect((await checked(detail)).stats[0], actor).toMatchObject({ id: post.id, visitors: visits });
}

test("replays public visits and compares publication and post traffic across date ranges", async () => {
  await withMemberPublication(
    async ({ page, password, openViewer, analyticsOrigin, origin, mailUrl }) => {
      assert(analyticsOrigin);
      await signIn(page, fixture.email, password);
      await assertWebSettings(page, true);
      await singlePostFixture(page.request, origin);
      const first = await publish(page, "Ferry traffic report", "ferry-traffic-report");
      const second = await publish(
        page,
        "Evening timetable",
        "evening-timetable",
        "posts",
        "2026-09-29T12:00:00Z",
      );
      const guide = await publish(page, "Harbor guide", "harbor-guide", "pages");
      const path = (post: Post) => new URL(post.url).pathname;
      const visitor = (name: string) =>
        openViewer({
          timezoneId: "UTC",
          userAgent: `Mozilla/5.0 Chrome/144.0.0.0 Safari/537.36 ParityVisit-${name}`,
        });
      await replay(await visitor("First"), "2026-11-16T12:00:00Z", [
        path(first),
        path(first),
        path(second),
      ]);
      await replay(await visitor("Second"), "2026-11-15T12:00:00Z", [path(first), path(guide)]);
      await replay(await visitor("Older"), "2026-11-06T12:00:00Z", [path(first), "/"]);
      await replay(await visitor("Outside"), "2026-10-10T12:00:00Z", [path(second)]);

      const { config } = await checked(await page.request.get(admin + "config/"));
      const state = await providerState(analyticsOrigin);
      expect(state.hits.map(({ path, timestamp }) => [path, timestamp.slice(0, 10)])).toEqual([
        [path(first), "2026-11-16"],
        [path(first), "2026-11-16"],
        [path(second), "2026-11-16"],
        [path(first), "2026-11-15"],
        [path(guide), "2026-11-15"],
        [path(first), "2026-11-06"],
        ["/", "2026-11-06"],
        [path(second), "2026-10-10"],
      ]);
      expect([...new Set(state.hits.map(({ site }) => site))]).toEqual([config.stats.id]);
      const analyticsPost = state.hits[0].post;
      expect(analyticsPost).toBeTruthy();
      if (worker) expect(analyticsPost).not.toBe(first.uuid);

      const ranked = await contentRows(page, period, { post_type: "post" });
      expect(
        ranked.map(({ pathname, title, post_id, visits }) => ({
          pathname,
          title,
          post_id,
          visits,
        })),
      ).toEqual(
        [first, second].map((item, index) => ({
          pathname: path(item),
          title: item.title,
          post_id: item.id,
          visits: index === 0 ? 3 : 1,
        })),
      );
      expect(
        (await contentRows(page, thisWeek, { post_uuid: analyticsPost })).map(
          ({ visits }) => visits,
        ),
      ).toEqual([2]);
      expect(await contentRows(page, empty)).toEqual([]);

      for (const [dates, views] of [
        [period, [3, 1]],
        [empty, [0, 0]],
      ] as const) {
        const top = await checked(
          await page.request.get(admin + "stats/top-posts-views/", { params: dates }),
        );
        expect(
          top.stats.map(
            ({ post_id, title, views }: { post_id: string; title: string; views: number }) => ({
              post_id,
              title,
              views,
            }),
          ),
        ).toEqual([
          { post_id: first.id, title: first.title, views: views[0] },
          { post_id: second.id, title: second.title, views: views[1] },
        ]);
      }
      const all = await checked(
        await page.request.post(admin + "stats/posts-visitor-counts/", {
          data: { postUuids: [first.uuid, second.uuid] },
        }),
      );
      expect(all.stats).toEqual([
        { data: { visitor_counts: { [first.uuid]: 3, [second.uuid]: 2 } } },
      ]);
      const postStats = async (id: string, status = 200) =>
        checked(await page.request.get(admin + `stats/posts/${id}/stats/`), status);
      expect((await postStats(first.id)).stats[0]).toMatchObject({ id: first.id, visitors: 3 });
      expect((await postStats("0123456789abcdef01234567", 404)).errors[0].type).toBe(
        "NotFoundError",
      );

      if (changed) await configureProvider(analyticsOrigin, "changed");
      await page.goto(overview);
      await page
        .getByTestId("Unique visitors")
        .getByTestId("kpi-card-header-value")
        .getByText("3", { exact: true })
        .waitFor();
      await page.getByTestId("top-posts-card").getByText(first.title, { exact: true }).waitFor();
      const latest = page.getByTestId("latest-post");
      await latest.getByText(first.title, { exact: true }).waitFor();
      await latest.getByText("Visitors", { exact: true }).waitFor();
      await latest.getByText("3", { exact: true }).waitFor();
      await capture(page, "overview");
      await page
        .getByRole(worker ? "link" : "button", { name: "Web traffic", exact: true })
        .click();
      await webMetrics(page, 3, 7);
      const topContent = page.getByTestId("top-content-card");
      await topContent.getByText(first.title, { exact: true }).waitFor();
      await capture(page, "web");
      await topContent.getByRole("tab", { name: "Pages", exact: true }).click();
      await topContent.getByText(guide.title, { exact: true }).waitFor();
      expect(await topContent.getByText(first.title, { exact: true }).isVisible()).toBe(false);
      await topContent.getByRole("tab", { name: "Posts", exact: true }).click();
      await topContent.getByText(first.title, { exact: true }).waitFor();
      expect(await topContent.getByText(guide.title, { exact: true }).isVisible()).toBe(false);
      await selectRange(page, "Last 7 days");
      await webMetrics(page, 2, 5);
      await selectRange(page, "Today");
      await webMetrics(page, 0, 0);
      await topContent.getByText("No visitors today", { exact: true }).waitFor();
      await capture(page, "web-empty");

      await page.goto(postWeb(first));
      await webMetrics(page, 3, 4);
      await capture(page, "post-web");
      await selectRange(page, "Last 7 days");
      await webMetrics(page, 2, 3);
      await selectRange(page, "Today");
      await page.getByText("No visitors today", { exact: true }).first().waitFor();
      await capture(page, "post-empty");
      expect((await providerState(analyticsOrigin)).reads).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            pipe: "api_kpis",
            status: 200,
            params: expect.objectContaining({ date_from: thisWeek.date_from, date_to: day }),
          }),
          expect.objectContaining({
            pipe: "api_kpis",
            status: 200,
            params: expect.objectContaining({
              date_from: day,
              date_to: day,
              post_uuid: analyticsPost,
            }),
          }),
        ]),
      );

      if (worker) {
        const publicHtml = await (await fetch(first.url)).text();
        expect(publicHtml.includes(first.uuid), "Public HTML omits the private preview UUID").toBe(
          false,
        );
        expect(publicHtml).toContain(`tb_post_uuid="${analyticsPost}"`);

        const member = await openViewer();
        await member.goto(first.url);
        const email = "analytics-reader@example.test";
        await requestLink(member, "signup", email);
        await followLink(member, mailUrl, "signup", 1, email);
        const memberUuid = await identity(member, true, email);
        assert(typeof memberUuid === "string" && memberUuid.length > 0);
        const signedIn = await member.request.get(first.url);
        expect(signedIn.status()).toBe(200);
        const privateHtml = await signedIn.text();
        expect(
          privateHtml.includes(`tb_member_uuid="${memberUuid}"`),
          "Signed-in tracker UUID",
        ).toBe(true);
        expect(privateHtml.includes('tb_member_status="free"'), "Signed-in tracker status").toBe(
          true,
        );
        const anonymous = await fetch(first.url);
        expect(anonymous.status).toBe(200);
        expect(
          (await anonymous.text()).includes(memberUuid),
          "Anonymous permalink omits the member UUID",
        ).toBe(false);

        expect(
          (await providerState(analyticsOrigin)).reads.some(({ params }) =>
            Object.values(params).some((value) => value.includes(first.uuid)),
          ),
          "Provider requests omit the private preview UUID",
        ).toBe(false);

        for (const enabled of [false, true]) {
          await checked(
            await page.request.put(admin + "settings/", {
              data: { settings: [{ key: "web_analytics", value: enabled }] },
            }),
          );
          const fresh = await fetch(first.url);
          expect(fresh.status).toBe(200);
          expect(
            (await fresh.text()).includes("ghost-stats.min.js"),
            `Warm permalink with analytics ${enabled}`,
          ).toBe(enabled);
        }
        const {
          posts: [current],
        } = await checked(await page.request.get(admin + `posts/${first.id}/`));
        await checked(
          await page.request.put(admin + `posts/${first.id}/`, {
            data: { posts: [{ status: "draft", updated_at: current.updated_at }] },
          }),
        );
        expect((await fetch(first.url)).status, "Withdrawn permalink").toBe(404);
        const preview = await fetch(new URL(`/p/${first.uuid}/`, first.url));
        expect(preview.status, "UUID preview remains available after withdrawal").toBe(200);
        const html = await preview.text();
        expect(html).toContain(fixture.body);
        expect(html).not.toContain("ghost-stats.min.js");
      }
      const draft = await checked(
        await page.request.post(admin + "posts/", {
          data: {
            posts: [
              { title: "Unpublished traffic report", lexical: content(fixture.body).lexical },
            ],
          },
        }),
        201,
      );
      expect((await postStats(draft.posts[0].id)).stats).toEqual([]);
    },
    { port: 2570, analytics: true },
  );
});

test("limits publication and post web reports to authorized staff viewers", async () => {
  await withMemberPublication(
    async (publication) => {
      const { page, password, openViewer, analyticsOrigin } = publication;
      assert(analyticsOrigin);
      await signIn(page, fixture.email, password);
      const post = await publish(page, "Traffic permissions report", "traffic-permissions-report");
      const reader = await openViewer({
        timezoneId: "UTC",
        userAgent: "Mozilla/5.0 Chrome/144.0 ParityVisit-Role",
      });
      await replay(reader, "2026-11-16T12:00:00Z", [new URL(post.url).pathname]);

      for (const [role, viewer] of await analyticsActors(publication)) {
        const allowed = ["Owner", "Administrator"].includes(role);
        await assertReportingAccess(role, viewer, post, "working");
        if (allowed) {
          await viewer.goto(web);
          await webMetrics(viewer, 1, 1);
          await viewer.goto(postWeb(post));
          await webMetrics(viewer, 1, 1);
        } else {
          const requests: string[] = [];
          viewer.on("request", (request) => {
            const url = new URL(request.url());
            if (url.pathname === tokenPath || url.origin === analyticsOrigin)
              requests.push(url.pathname);
          });
          for (const path of [web, postWeb(post)]) {
            await viewer.goto(path);
            if (worker && role !== "Anonymous")
              await viewer.getByText("Access denied", { exact: true }).waitFor();
            else await viewer.waitForURL((url) => !url.hash.includes("/analytics"));
            expect(await viewer.getByTestId("web-graph").isVisible(), role).toBe(false);
            expect(
              await viewer.getByRole("tab", { name: /Unique visitors/ }).isVisible(),
              role,
            ).toBe(false);
          }
          expect(requests, role).toEqual([]);
        }
      }
    },
    { port: 2574, analytics: true },
  );
});

test("distinguishes a failing provider from a date range with no visits", async () => {
  await withMemberPublication(
    async (publication) => {
      const { page, password, analyticsOrigin, openViewer } = publication;
      assert(analyticsOrigin);
      await signIn(page, fixture.email, password);
      const post = await publish(
        page,
        "Provider availability report",
        "provider-availability-report",
      );
      const visitor = await openViewer({
        timezoneId: "UTC",
        userAgent: "Mozilla/5.0 Chrome/144.0 ParityVisit-Outage",
      });
      await replay(visitor, "2026-11-16T12:00:00Z", [new URL(post.url).pathname]);
      await configureProvider(analyticsOrigin, "failing");
      await assertWebSettings(page, true);

      const pipe = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return (
          url.origin === analyticsOrigin &&
          url.pathname === "/v0/pipes/api_kpis.json" &&
          response.request().method() === "GET"
        );
      });
      await page.goto(web);
      expect((await pipe).status(), "Admin received a provider failure").toBe(503);
      if (worker) {
        await page
          .getByRole("alert")
          .filter({ hasText: "Web analytics could not be loaded." })
          .waitFor();
      } else {
        // Pinned Ghost renders zero KPIs on a failed Tinybird read.
        await webMetrics(page, 0, 0);
        await page
          .getByTestId("top-content-card")
          .getByText("No visitors in the last 30 days")
          .waitFor();
      }
      await capture(page, "provider-failure");
      for (const [role, viewer] of await analyticsActors(publication)) {
        await assertReportingAccess(role, viewer, post, "failing");
      }
      await configureProvider(analyticsOrigin);
      if (worker) await page.getByRole("button", { name: "Retry", exact: true }).click();
      else await page.reload();
      await webMetrics(page, 1, 1);
      await page.getByTestId("top-content-card").getByText(post.title, { exact: true }).waitFor();
      const state = await providerState(analyticsOrigin);
      expect(state.hits).toHaveLength(1);
      expect(
        state.reads.filter(({ pipe }) => pipe === "api_kpis").map(({ status }) => status),
      ).toEqual(expect.arrayContaining([503, 200]));
    },
    { port: 2578, analytics: true },
  );
});

test("leaves web analytics unavailable without provider configuration", async () => {
  await withMemberPublication(
    async (publication) => {
      const { page, password } = publication;
      await signIn(page, fixture.email, password);
      await assertWebSettings(page, false);
      const front = await page.request.get("/");
      expect(front.status()).toBe(200);
      expect(await front.text()).not.toContain("ghost-stats.min.js");
      const remoteAnalytics: string[] = [];
      page.on("request", (request) => {
        if (new URL(request.url()).pathname.startsWith("/v0/pipes/")) remoteAnalytics.push("pipe");
      });
      await page.goto(web);
      if (worker) {
        await page.getByText("Web analytics is not configured.", { exact: true }).waitFor();
      } else {
        await page.waitForURL((url) => /^#\/analytics\/?$/.test(url.hash));
        await page.getByRole("button", { name: "Overview", exact: true }).waitFor();
        await page.getByTestId("latest-post").getByText("Coming soon", { exact: true }).waitFor();
        expect(
          await page.getByRole("button", { name: "Web traffic", exact: true }).isVisible(),
        ).toBe(false);
      }
      expect(await page.getByTestId("web-graph").isVisible()).toBe(false);
      expect(remoteAnalytics).toEqual([]);
      await capture(page, "provider-absent");
      const post = await publish(
        page,
        "Unconfigured analytics report",
        "unconfigured-analytics-report",
      );
      for (const [role, viewer] of await analyticsActors(publication)) {
        await assertReportingAccess(role, viewer, post, "absent");
      }
    },
    { port: 2582 },
  );
});

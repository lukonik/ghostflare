import { setTimeout as delay } from "node:timers/promises";
import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { ingestionSink, visitor, type Hit } from "../analytics-ingestion-sink";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const mode = import.meta.env.MODE;
const day = "2026-11-16";
const secondTitle = "Afternoon sailing";

async function publish(page: Page, title: string, link?: string) {
  const body = title + " departures are listed here.";
  const document = JSON.parse(content(body).lexical);
  const line = document.root.children[0];
  if (link)
    line.children.push({
      type: "link",
      version: 1,
      direction: "ltr",
      format: "",
      indent: 0,
      url: link,
      children: [{ ...line.children[0], text: secondTitle }],
    });
  const response = await page.request.post(admin + "posts/", {
    maxRedirects: 0,
    data: { posts: [{ title, status: "published", lexical: JSON.stringify(document) }] },
  });
  expect(response.status(), "Publish article").toBe(201);
  const { url, id, uuid } = (await response.json()).posts[0];
  // #64: the Worker exposes a public UUIDv8 derived from the record ID.
  const publicId = id.slice(0, 8) + "-" + id.slice(8, 12) + "-8000-8000-" + id.slice(12);
  return { title, body, path: new URL(url).pathname, post: worker ? publicId : uuid };
}

async function readable(page: Page, article: Awaited<ReturnType<typeof publish>>) {
  expect(await page.evaluate(() => document.visibilityState)).toBe("visible");
  expect(new URL(page.url()).pathname).toBe(article.path);
  expect(
    await page.getByRole("heading", { name: article.title, exact: true }).first().isVisible(),
  ).toBe(true);
  expect(await page.getByText(article.body).first().isVisible()).toBe(true);
}

test("keeps a refused page hit out of storage and accepts two fresh navigations", async () => {
  await withMemberPublication(
    async ({ page, password, origin, analyticsOrigin, openViewer }) => {
      assert(analyticsOrigin && new URL(analyticsOrigin).hostname === "127.0.0.1");
      const session = await page.request.post(admin + "session/", {
        data: { username: fixture.email, password },
        maxRedirects: 0,
      });
      expect(session.status()).toBe(201);
      const config = await page.request.get(admin + "config/", { maxRedirects: 0 });
      expect(config.status()).toBe(200);
      const site = (await config.json()).config.stats.id;
      assert(typeof site === "string" && site.length > 0);
      const second = await publish(page, secondTitle);
      const first = await publish(page, "Morning sailing", origin + second.path);
      expect(first.post !== second.post).toBe(true);
      const posts = new Map([first, second].map((article) => [article.path, article.post]));
      const sink = await ingestionSink(origin, site, posts);
      try {
        const reader = await openViewer({ timezoneId: "UTC", userAgent: visitor });
        await reader.addInitScript("window.__GHOST_SYNTHETIC_MONITORING__ = true");
        await reader.clock.setFixedTime(new Date(day + "T12:00:00Z"));
        expect((await reader.context().cookies()).length).toBe(0);
        // Chromium can bypass OPTIONS with request interception. Exercise the
        // preflight contract separately from the actual browser POSTs.
        const endpoint = sink.endpoint + "?name=analytics_events";
        const preflight = await fetch(endpoint, {
          method: "OPTIONS",
          redirect: "error",
          headers: {
            Origin: origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,x-site-uuid",
          },
        });
        expect(preflight.status).toBe(204);
        expect(preflight.headers.get("access-control-allow-origin")).toBe(origin);
        expect(preflight.headers.get("access-control-allow-methods")).toBe("POST");
        expect(preflight.headers.get("access-control-allow-headers")).toBe(
          "content-type,x-site-uuid",
        );
        expect(sink.stats().preflights).toBe(1);

        // Redirect only the configured reporting fixture's data-host before
        // the deferred tracker starts. Keep both scripts and documents intact.
        await reader.addInitScript(
          ({ from, to }) => {
            const observer = new MutationObserver(() => {
              const script = document.querySelector<HTMLScriptElement>(
                'script[data-host="' + from + '"]',
              );
              if (!script) return;
              script.dataset.host = to;
              observer.disconnect();
            });
            observer.observe(document, { subtree: true, childList: true });
          },
          { from: analyticsOrigin + "/v0/events", to: sink.endpoint },
        );
        // Playwright routes see only the first request of a redirect chain.
        // Stop redirects at the response stage before Chromium can follow them.
        const cdp = await reader.context().newCDPSession(reader);
        let redirects = 0;
        cdp.on("Fetch.requestPaused", async ({ requestId, responseStatusCode }) => {
          if ([301, 302, 303, 307, 308].includes(responseStatusCode ?? 0)) {
            redirects++;
            await cdp.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
          } else {
            await cdp.send("Fetch.continueRequest", { requestId });
          }
        });
        await cdp.send("Fetch.enable", {
          patterns: [{ urlPattern: "*", requestStage: "Response" }],
        });
        let blockedHits = 0;
        await reader.route("**/*", async (route) => {
          const request = route.request();
          if (request.url() === endpoint && ["OPTIONS", "POST"].includes(request.method())) {
            const headers = await request.allHeaders();
            if (headers.cookie || headers.authorization || request.redirectedFrom()) {
              blockedHits++;
              return route.abort();
            }
            return route.continue();
          }
          const url = new URL(request.url());
          if (url.origin !== origin || request.redirectedFrom()) {
            if (url.pathname === "/v0/events") blockedHits++;
            return route.abort();
          }
          if (request.isNavigationRequest() && (!posts.has(url.pathname) || url.search))
            return route.abort();
          return route.fallback();
        });
        await reader.bringToFront();
        const statuses: number[] = [];
        let trackers = 0;
        reader.on("response", (res) => {
          const url = new URL(res.url());
          if (
            url.origin === origin &&
            url.pathname === "/public/ghost-stats.min.js" &&
            res.status() === 200
          )
            trackers++;
          if (res.url() === endpoint && res.request().method() === "POST")
            statuses.push(res.status());
        });
        const navigate = async (article: typeof first, click = false) => {
          const hit = reader.waitForResponse(
            (res) => res.url() === endpoint && res.request().method() === "POST",
          );
          const document = reader.waitForResponse(
            (res) => res.request().isNavigationRequest() && res.url() === origin + article.path,
          );
          const [response, loaded] = await Promise.all([
            hit,
            document,
            click
              ? reader.getByRole("link", { name: secondTitle, exact: true }).first().click()
              : reader.goto(article.path),
          ]);
          expect(loaded.status()).toBe(200);
          expect(await response.finished()).toBeNull();
          await readable(reader, article);
        };
        await navigate(first);
        expect(statuses).toEqual([503]);
        const hidden = await reader.evaluateHandle(() => {
          let hidden = false;
          document.addEventListener("visibilitychange", () => {
            hidden = true;
          });
          return () => hidden;
        });
        await delay(6000);
        expect(
          await hidden.evaluate((changed) => changed()),
          "Uninterrupted visible interval",
        ).toBe(false);
        await hidden.dispose();
        await readable(reader, first);
        expect(sink.attempts.length, "No retry while visible").toBe(1);
        expect(sink.stats().rows, "Refusal before insert").toBe(0);
        sink.recover();
        await navigate(second, true);
        await navigate(first);
        await reader.context().close();
        expect(statuses).toEqual([503, 202, 202]);
        expect(trackers, "Original local tracker on every document").toBe(3);
        expect(blockedHits).toBe(0);
        expect(redirects).toBe(0);
        expect(sink.stats().invalid).toBe(0);
        const attempts = sink.attempts.map((hit) => ({ ...hit }));
        expect(attempts.map(({ path, status, day }) => [path, status, day])).toEqual([
          [first.path, 503, day],
          [second.path, 202, day],
          [first.path, 202, day],
        ]);
        const rows = await sink.reopen();
        if (mode === "changed-persistence") rows.unshift({ ...attempts[0] });
        if (mode === "changed-identity") attempts[2].event = attempts[0].event;
        expect(new Set(attempts.map((hit) => hit.event)).size, "Fresh event identities").toBe(3);
        const matches = (row: Hit, index: number) => {
          const attempt = attempts[index + 1];
          return (
            attempt &&
            row.event === attempt.event &&
            row.site === site &&
            row.post === posts.get(attempt.path) &&
            row.path === attempt.path &&
            row.day === day
          );
        };
        expect(
          rows.length === 2 && rows.every(matches),
          "Reopened storage contains only accepted hits in order",
        ).toBe(true);
      } finally {
        await sink.dispose();
      }
    },
    { port: 28610, analytics: true },
  );
});

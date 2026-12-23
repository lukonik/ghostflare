import { randomUUID } from "node:crypto";
import type { APIRequestContext, APIResponse, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, type MailPublication, withMemberPublication, worker } from "../member-helpers";
import type { BulkAttempt, MailgunEvent } from "../staff-mail";

const changed = import.meta.env.MODE === "changed";
const eventSecret = randomUUID();
const title = "The morning ferry report";
const section = "Harbor news";
const destinations = ["https://example.test/ferry-timetable", "https://example.test/pier-map"];
const placements = [
  { label: "Ferry timetable", url: destinations[0] },
  { label: "Pier map", url: destinations[1] },
  { label: "More ferry times", url: destinations[0] },
];
const recipients = ["ada", "ben", "cora", "drew"].map((name) => name + "-ferry@example.test");
const statsPath = admin + "stats/";
const webhook = "/members/webhooks/newsletter/";

async function checked(response: APIResponse, status = 200) {
  expect(response.status(), new URL(response.url()).pathname).toBe(status);
  return response.json();
}

function newsletterContent() {
  const document = JSON.parse(content("Check these ferry resources.").lexical);
  const line = document.root.children[0];
  const [text] = line.children;
  for (const { label, url } of placements) {
    line.children.push(
      { ...text, text: " " },
      {
        type: "link",
        version: 1,
        direction: "ltr",
        format: "",
        indent: 0,
        url,
        children: [{ ...text, text: label }],
      },
    );
  }
  return JSON.stringify(document);
}

async function seed(api: APIRequestContext) {
  const {
    newsletters: [newsletter],
  } = await checked(await api.get(admin + "newsletters/"));
  for (const email of recipients) {
    await checked(
      await api.post(admin + "members/", {
        data: { members: [{ email, newsletters: [{ id: newsletter.id }] }] },
      }),
      201,
    );
  }
  const {
    posts: [draft],
  } = await checked(
    await api.post(admin + "posts/", {
      data: { posts: [{ title, lexical: newsletterContent(), tags: [section] }] },
    }),
    201,
  );
  const {
    posts: [post],
  } = await checked(
    await api.put(admin + "posts/" + draft.id + "/", {
      params: { newsletter: newsletter.slug, email_segment: "all" },
      data: { posts: [{ status: "published", updated_at: draft.updated_at }] },
    }),
  );
  assert(post.email?.id, "Expected the published post to have a newsletter email");
  return {
    postId: post.id as string,
    emailId: post.email.id as string,
    newsletterId: newsletter.id as string,
  };
}

async function emailCounts(api: APIRequestContext, emailId: string) {
  const {
    emails: [email],
  } = await checked(await api.get(admin + "emails/" + emailId + "/"));
  return {
    status: email.status,
    sent: email.email_count,
    delivered: email.delivered_count,
    opened: email.opened_count,
    failed: email.failed_count,
  };
}

function deliveryEvents(attempts: BulkAttempt[]): MailgunEvent[] {
  // Recent events are old enough to pass Ghost's one-minute ingestion margin.
  const timestamp = Math.floor(Date.now() / 1000) - 180;
  function event(index: number, event: MailgunEvent["event"], severity?: MailgunEvent["severity"]) {
    const attempt = attempts[index];
    assert(attempt.messageId, "Expected a message ID for every submission");
    return {
      id: randomUUID(),
      event,
      timestamp,
      recipient: attempt.to,
      severity,
      ...(severity
        ? {
            "delivery-status": {
              code: severity === "permanent" ? 550 : 450,
              message: "Synthetic delivery failure",
            },
          }
        : {}),
      "user-variables": { "email-id": attempt.emailId ?? "" },
      message: { headers: { "message-id": attempt.messageId } },
    };
  }
  const delivered = event(0, "delivered");
  const opened = event(0, "opened");
  const failed = event(3, "failed", "permanent");
  return [
    delivered,
    delivered,
    { ...delivered, id: randomUUID() },
    event(1, "delivered"),
    event(2, "failed", "temporary"),
    event(2, "delivered"),
    failed,
    failed,
    opened,
    opened,
    { ...opened, id: randomUUID() },
    event(1, "opened"),
  ];
}

async function replayDelivery(publication: MailPublication, attempts: BulkAttempt[]) {
  const events = deliveryEvents(attempts);
  if (worker) {
    const api = publication.page.request;
    const response = await api.post(webhook, {
      data: {
        messageId: attempts[2].messageId,
        event: "opened",
        timestamp: new Date(events[0].timestamp * 1000).toISOString(),
      },
    });
    expect(response.status(), "Uncredentialed provider request").toBe(403);
    for (const event of events) {
      const data = {
        messageId: event.message.headers["message-id"],
        event: event.event,
        severity: event.severity,
        timestamp: new Date(event.timestamp * 1000).toISOString(),
      };
      const response = await api.post(webhook, {
        headers: { Authorization: "Bearer " + eventSecret },
        data,
      });
      expect(response.status(), "Accept the " + event.event + " event").toBe(204);
    }
  } else {
    expect(attempts.every(({ emailId }) => emailId === attempts[0].emailId && !!emailId)).toBe(
      true,
    );
    const response = await fetch(new URL("/bulk-mail/events/", publication.mailUrl), {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(events),
    });
    expect(response.status).toBe(204);
    assert(publication.pollNewsletterEvents, "Expected a disposable Ghost analytics poll");
    expect(publication.pollNewsletterEvents()).toEqual({ deliveredAndFailed: 8, opened: 4 });
  }
}

function trackedLinks(attempt: BulkAttempt, origin: string) {
  const anchors = [...attempt.html.matchAll(/<a\b[^>]*?\bhref="([^"]+)"[^>]*>([^<]+)<\/a>/gi)];
  return placements.map(({ label }) => {
    const href = anchors.find(([, , text]) => text === label)?.[1];
    assert(href, "Expected a captured link for " + label);
    const url = new URL(href.replaceAll("&amp;", "&"), origin);
    assert(
      url.origin === origin && url.pathname.startsWith("/r/"),
      "Expected a local tracked link",
    );
    return url.pathname + url.search;
  });
}

async function followTrackedLink(api: APIRequestContext, path: string, expected: string) {
  const response = await api.get(path, { maxRedirects: 0 });
  expect(response.status(), "Follow a real link from the captured newsletter").toBe(302);
  const destination = new URL(response.headers().location);
  expect(destination.origin + destination.pathname).toBe(expected);
}

async function replayClicks(api: APIRequestContext, attempts: BulkAttempt[], origin: string) {
  const [ada, ben] = attempts.map((attempt) => trackedLinks(attempt, origin));
  for (const [path, index] of [
    [ada[0], 0],
    [ada[0], 0],
    [ben[0], 0],
    [ada[1], 1],
  ] as const) {
    await followTrackedLink(api, path, destinations[index]);
  }
  const [coraFirst] = trackedLinks(attempts[2], origin);
  const head = await api.head(coraFirst, { maxRedirects: 0 });
  expect(head.status(), "Check the redirect without counting another reader").toBe(302);
}

type LinkRow = {
  link: { from: string; to: string };
  count: { clicks: number };
};

async function linkCounts(api: APIRequestContext, linksPath: string, tracked: string[]) {
  const { links }: { links: LinkRow[] } = await checked(await api.get(linksPath));
  return tracked.map((path) => {
    const row = links.find(({ link }) => new URL(link.from).pathname === path.split("?")[0]);
    return row?.count.clicks;
  });
}

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  if (!worker && scene === "post") {
    // SVG paths in Ghost's Recharts radial bars animate in JavaScript.
    await page.waitForTimeout(1700);
  }
  await page.screenshot({
    path:
      "test-results/newsletter-analytics/" +
      (worker ? "worker" : "ghost") +
      "-" +
      scene +
      "-1280.png",
    animations: "disabled",
  });
}

test("Report newsletter delivery, unique opens and unique clicks to staff", async () => {
  await withMemberPublication(
    async (publication) => {
      const { page, password, mailUrl, openViewer, origin } = publication;
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.route("https://fonts.bunny.net/css?**", (route) =>
        route.fulfill({ contentType: "text/css", body: "" }),
      );
      const api = page.request;
      expect(
        (
          await api.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      const { postId, emailId, newsletterId } = await seed(api);
      const emailPath = admin + "emails/" + emailId + "/";
      const postStatsPath = statsPath + "posts/" + postId + "/stats/";
      const postPath = admin + "posts/" + postId + "/?include=email,newsletter,count.clicks";
      const linksPath = admin + "links/?filter=" + encodeURIComponent("post_id:'" + postId + "'");
      const basicPath = statsPath + "newsletter-basic-stats/?newsletter_id=" + newsletterId;
      const combinedPath = statsPath + "newsletter-stats/?newsletter_id=" + newsletterId;
      const topPath = statsPath + "top-posts-views/";
      const clickPath =
        statsPath + "newsletter-click-stats/?newsletter_id=" + newsletterId + "&post_ids=" + postId;
      await expect
        .poll(() => emailCounts(api, emailId), { timeout: 15_000 })
        .toEqual({
          status: "submitted",
          sent: 4,
          delivered: 0,
          opened: 0,
          failed: 0,
        });
      const mailbox = await fetch(new URL("/bulk-mail/attempts/", mailUrl));
      expect(mailbox.status).toBe(200);
      const { attempts }: { attempts: BulkAttempt[] } = await mailbox.json();
      attempts.sort((a, b) => a.to.localeCompare(b.to));
      expect(attempts.map(({ to, outcome }) => [to, outcome])).toEqual(
        recipients.map((to) => [to, "accepted"]),
      );

      const reader = await openViewer();
      for (const path of [
        emailPath,
        postStatsPath,
        postPath,
        linksPath,
        basicPath,
        clickPath,
        combinedPath,
        topPath,
      ]) {
        expect((await reader.request.get(path)).status(), "Anonymous report request").toBe(403);
      }
      await replayDelivery(publication, attempts);
      await replayClicks(reader.request, attempts, origin);
      const counts = await emailCounts(api, emailId);
      expect(
        changed ? { ...counts, opened: counts.opened + 1 } : counts,
        "Repeated open must not increase the reported total",
      ).toEqual({ status: "submitted", sent: 4, delivered: 3, opened: 2, failed: 1 });
      const {
        posts: [post],
      } = await checked(await api.get(postPath));
      expect(post).toMatchObject({
        newsletter: { id: newsletterId },
        email: { email_count: 4, delivered_count: 3, opened_count: 2, failed_count: 1 },
        count: { clicks: 2 },
      });

      const {
        stats: [postStats],
      } = await checked(await api.get(postStatsPath));
      expect(postStats).toMatchObject({
        id: postId,
        recipient_count: 4,
        opened_count: 2,
        open_rate: 50,
      });
      const {
        stats: [basic],
      } = await checked(await api.get(basicPath));
      expect(basic).toMatchObject({
        post_id: postId,
        post_title: title,
        sent_to: 4,
        total_opens: 2,
        open_rate: 0.5,
      });
      const {
        stats: [click],
      } = await checked(await api.get(clickPath));
      expect(click).toMatchObject({ post_id: postId, total_clicks: 2, click_rate: 0.5 });
      const {
        stats: [combined],
      } = await checked(await api.get(combinedPath));
      expect(combined).toMatchObject({
        post_id: postId,
        sent_to: 4,
        total_opens: 2,
        total_clicks: 2,
        // Pinned SQLite's combined query divides integers. The split queries above return fractions.
        open_rate: 0,
        click_rate: 0,
      });
      expect(combined.send_date).toBe(basic.send_date);
      expect(new Date(basic.send_date.replace(" ", "T").replace(/Z?$/, "Z")).getTime()).toBe(
        new Date(post.published_at).getTime(),
      );
      const { stats: top } = await checked(await api.get(topPath));
      expect(top.find(({ post_id }: { post_id: string }) => post_id === postId)).toMatchObject({
        sent_count: 4,
        opened_count: 2,
        clicked_count: 2,
        open_rate: 50,
        click_rate: 50,
      });
      const { links }: { links: LinkRow[] } = await checked(await api.get(linksPath));
      expect(
        links.flatMap(({ link, count }) => {
          const url = new URL(link.to);
          const destination = url.origin + url.pathname;
          return destinations.includes(destination) && count.clicks
            ? [[destination, count.clicks]]
            : [];
        }),
      ).toEqual([
        [destinations[0], 2],
        [destinations[1], 1],
      ]);

      await page.goto("/ghost/#/posts/");
      const listedPost = page.getByTestId("posts-list-item").filter({ hasText: title });
      await listedPost.waitFor();
      expect
        .soft(await listedPost.innerText(), "Tagged newsletter byline")
        .toContain("in " + section);
      const action = listedPost.getByTestId("post-list-item-action");
      expect(await action.getAttribute("aria-label"), "Emailed post action").toBe("Post analytics");
      await capture(page, "listing");
      await action.click();
      await page.waitForURL((url) => url.hash.startsWith("#/posts/analytics/" + postId));
      await page.goto("/ghost/#/posts/analytics/" + postId + "/newsletter");
      await page.getByText(title, { exact: true }).first().waitFor();
      for (const [label, value] of [
        ["Sent", "4"],
        ["Opened", "2"],
        ["Clicked", "2"],
      ]) {
        const card = worker
          ? page.getByTestId("newsletter-" + label.toLowerCase())
          : page.getByText(label, { exact: true }).first().locator("..");
        await expect
          .poll(async () => (await card.innerText()).trim().split(/\s+/))
          .toContain(value);
      }
      const linkCard = page.getByTestId("newsletter-clicks-card");
      await linkCard.getByText("Newsletter clicks", { exact: true }).waitFor();
      for (const [index, destination] of destinations.entries()) {
        const rows = worker
          ? linkCard.getByTestId("newsletter-link-row")
          : linkCard.locator("div").filter({ has: page.locator("[data-type=value-abs]") });
        const row = rows.filter({ has: page.locator('a[href="' + destination + '"]') }).last();
        await expect
          .poll(async () => (await row.innerText()).split(/\s+/))
          .toContain(String(2 - index));
      }
      await capture(page, "post");

      await page.goto("/ghost/#/analytics/newsletters");
      await page.getByText("Top newsletters", { exact: true }).first().waitFor();
      const row = page.getByRole("row", { name: new RegExp(title) });
      await expect
        .poll(async () =>
          (await row.getByRole("cell").allInnerTexts()).slice(2).map((cell) => cell.trim()),
        )
        .toEqual(["4", "50%", "50%"]);
      for (const [name, scene] of [
        ["open", "publication-open-rate"],
        ["click", "publication-click-rate"],
      ]) {
        const tab = page.getByRole("tab", { name: new RegExp("Avg\\. " + name + " rate") });
        await tab.click();
        expect(await tab.getAttribute("aria-selected")).toBe("true");
        await expect.poll(async () => (await tab.innerText()).trim()).toContain("50%");
        if (worker) {
          await page.getByRole("figure", { name: "Avg. " + name + " rate" }).waitFor();
        } else {
          await page
            .getByText("Newsletters " + name + "s in this period", { exact: true })
            .waitFor();
        }
        await page.mouse.move(8, 8);
        await capture(page, scene);
      }

      const ada = trackedLinks(attempts[0], origin);
      expect(new Set(ada.map((path) => path.split("?")[0])).size, "Distinct link placements").toBe(
        3,
      );
      expect(await linkCounts(api, linksPath, ada)).toEqual([2, 1, 0]);
      for (let repeat = 0; repeat < 2; repeat++) {
        await followTrackedLink(reader.request, ada[2], destinations[0]);
        await expect.poll(() => linkCounts(api, linksPath, ada)).toEqual([2, 1, 1]);
        const {
          posts: [current],
        } = await checked(await api.get(postPath));
        expect(current.count.clicks, "Distinct readers of the edition").toBe(2);
      }
      if (worker) {
        // Reopen from the ranking. One reader used both timetable links,
        // so the grouped row sums three visits by two distinct readers.
        await row.getByRole("link", { name: title }).click();
        await page.getByRole("link", { name: "Newsletter", exact: true }).click();
        await page.getByTestId("post-newsletter-report").waitFor();
        const timetable = page
          .getByTestId("newsletter-link-row")
          .filter({ hasText: "ferry-timetable" });
        await expect.poll(async () => (await timetable.innerText()).split(/\s+/)).toContain("3");
        expect(await page.getByTestId("newsletter-clicked").innerText()).toBe("2");
        // End the session without navigating away. A rejected background
        // poll must remove private data already in the query cache.
        expect((await api.delete(admin + "session/")).status()).toBe(204);
        await page
          .getByText("You don’t have permission to open this page.", { exact: true })
          .waitFor({ timeout: 15_000 });
        expect(await page.getByTestId("post-newsletter-report").count()).toBe(0);
        expect(await page.getByTestId("newsletter-clicks-card").count()).toBe(0);
        expect(await page.getByText(title, { exact: true }).count()).toBe(0);
      }
    },
    { port: 2558, acceptBulk: true, newsletterEventSecret: eventSecret },
  );
});

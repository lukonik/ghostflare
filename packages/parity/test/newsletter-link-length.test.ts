import type { APIRequestContext, APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import type { BulkAttempt } from "../staff-mail";

const recipient = "harbor@example.test";
const labels = ["Jetty", "Buoy", "Channel"];

async function checked(response: APIResponse, status = 200) {
  expect(response.status(), new URL(response.url()).pathname).toBe(status);
  return response.json();
}

async function send(api: APIRequestContext, slug: string, title: string, urls: string[]) {
  const { root } = JSON.parse(content("Navigation report").lexical);
  const line = root.children[0];
  const [text] = line.children;
  for (const [i, url] of urls.entries()) {
    line.children.push(
      { ...text, text: " " },
      {
        type: "link",
        version: 1,
        direction: "ltr",
        format: "",
        indent: 0,
        url,
        children: [{ ...text, text: labels[i] }],
      },
    );
  }
  const {
    posts: [draft],
  } = await checked(
    await api.post(admin + "posts/", {
      data: { posts: [{ title, lexical: JSON.stringify({ root }) }] },
    }),
    201,
  );
  const {
    posts: [post],
  } = await checked(
    await api.put(admin + "posts/" + draft.id + "/", {
      params: { newsletter: slug, email_segment: "all" },
      data: { posts: [{ status: "published", updated_at: draft.updated_at }] },
    }),
  );
  assert(post.email?.id, "Expected an edition");
  const path = admin + "emails/" + post.email.id + "/";
  await expect
    .poll(async () => (await checked(await api.get(path))).emails[0].status, { timeout: 15000 })
    .toBe("submitted");
  return post.id as string;
}

interface LinkRow {
  link: { from: string; to: string };
  count: { clicks: number };
}

async function measurements(
  api: APIRequestContext,
  reader: APIRequestContext,
  origin: string,
  uuid: string,
  post: string,
  attempt: BulkAttempt,
  urls: string[],
) {
  const anchors = [
    ...attempt.html.matchAll(/<a\b[^>]*?\bhref="([^"]+)"[^>]*>([^<]+)<\/a>/gi),
  ].filter(([, , label]) => labels.includes(label));
  expect(anchors.map(([, , label]) => label)).toEqual(labels.slice(0, urls.length));
  const path = admin + "links/?filter=" + encodeURIComponent("post_id:'" + post + "'");
  const rows = async (): Promise<LinkRow[]> => (await checked(await api.get(path))).links;
  const before = await rows();
  const placements = [];
  const clicks = (records: LinkRow[]) => records.map((row) => row.count.clicks).sort();
  expect(clicks(before).every((n) => n === 0)).toBe(true);
  for (const [i, [, href, label]] of anchors.entries()) {
    const url = new URL(href.replaceAll("&amp;", "&"));
    const expected = urls[i] + "?ref=" + new URL(origin).hostname;
    if (url.origin !== origin) {
      expect(url.href === urls[i], label + " direct destination").toBe(true);
      placements.push({ label, tracked: false });
      continue;
    }
    assert(
      !url.username && !url.password && !url.hash && /^\/r\/[a-zA-Z0-9-]+\/?$/.test(url.pathname),
      "Expected a publication redirect",
    );
    expect(url.search === "?m=" + uuid, label + " reader").toBe(true);
    const matches = before.filter(
      ({ link }) => new URL(link.from, origin).pathname === url.pathname,
    );
    expect(matches.length, label + " redirect rows").toBe(1);
    const [row] = matches;
    expect(row.link.to === expected, label + " registered destination").toBe(true);
    expect(row.count.clicks).toBe(0);
    for (let visit = 1; visit <= 2; visit++) {
      const res = await reader.get(url.pathname + url.search, { maxRedirects: 0 });
      expect(res.status(), label + " visit " + visit).toBe(302);
      expect(res.headers().location === expected, label + " location").toBe(true);
    }
    placements.push({ label, tracked: true });
  }
  const after = await rows();
  const summarize = (records: LinkRow[]) =>
    records
      .filter(({ link }) => new URL(link.to).hostname === "harbor.invalid")
      .map(({ link, count }) => {
        const i = urls.findIndex((url) => link.to === url + "?ref=" + new URL(origin).hostname);
        assert(i >= 0, "Unexpected registered placement");
        return { label: labels[i], clicks: count.clicks };
      })
      .sort((a, b) => labels.indexOf(a.label) - labels.indexOf(b.label));
  expect(summarize(after).map((row) => row.label)).toEqual(
    summarize(before).map((row) => row.label),
  );
  expect(clicks(after).filter(Boolean).length).toBe(placements.filter((p) => p.tracked).length);
  const {
    posts: [current],
  } = await checked(await api.get(admin + "posts/" + post + "/?include=count.clicks"));
  return { placements, rows: summarize(after), readers: current.count.clicks };
}
test("Track newsletter placements on either side of the redirect length limit", async () => {
  await withMemberPublication(
    async ({ page, password, mailUrl, origin, openViewer }) => {
      const api = page.request;
      expect(
        (
          await api.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      const {
        newsletters: [newsletter],
      } = await checked(await api.get(admin + "newsletters/"));
      const {
        members: [member],
      } = await checked(
        await api.post(admin + "members/", {
          data: { members: [{ email: recipient, newsletters: [{ id: newsletter.id }] }] },
        }),
        201,
      );
      const reader = await openViewer();
      for (const [index, middle] of [80, 2001, 2000].entries()) {
        const suffix = "?ref=" + new URL(origin).hostname;
        const urls = (index ? [1999, middle, 2000] : [80]).map((n, i) =>
          ("https://harbor.invalid/" + index + "/" + i + "/").padEnd(n - suffix.length, "x"),
        );
        const post = await send(api, newsletter.slug, "Report " + index, urls);
        const { attempts }: { attempts: BulkAttempt[] } = await (
          await fetch(new URL("/bulk-mail/attempts/", mailUrl))
        ).json();

        expect(attempts.length).toBe(index + 1);
        const attempt = attempts[index];
        expect(attempt.to === recipient && attempt.outcome === "accepted").toBe(true);
        const result = await measurements(
          api,
          reader.request,
          origin,
          member.uuid,
          post,
          attempt,
          urls,
        );
        const observed = structuredClone(result);
        if (middle === 2001) {
          if (import.meta.env.MODE === "changed-middle")
            observed.placements[1].tracked = !observed.placements[1].tracked;
          if (import.meta.env.MODE === "changed-neighbor") observed.rows[0].clicks++;
        }
        // Strict mode always requires Ghost's whole-edition fallback. The Worker
        // currently skips only the oversized destination and tracks both neighbors.
        const oversized = middle === 2001;
        const fallback = oversized && (!worker || import.meta.env.MODE === "strict");
        const order = labels.slice(0, urls.length);
        expect.soft(observed, "Tagged middle length " + middle).toEqual({
          placements: order.map((label, i) => ({
            label,
            tracked: !fallback && !(oversized && i === 1),
          })),
          rows: order
            .filter((_, i) => !oversized || i === 0 || (!fallback && i === 2))
            .map((label) => ({ label, clicks: fallback ? 0 : 1 })),
          readers: fallback ? 0 : 1,
        });
      }
    },
    { port: 28179, acceptBulk: true },
  );
});

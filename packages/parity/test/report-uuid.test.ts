import type { APIResponse, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const stats = admin + "stats/";
const date = "2026-11-16";
const dates = { date_from: date, date_to: date, timezone: "UTC" };
const missingUuid = "00000000-0000-4000-8000-000000000001";
const body = { post: "Harbor departure intervals.", page: "Harbor ticket office hours." };
type Resource = "posts" | "pages";

interface Entry {
  id: string;
  uuid: string;
  path: string;
  type: "post" | "page";
  resource: Resource;
  title: string;
  updated_at: string;
}

interface TopRow {
  post_id?: string;
  post_uuid?: string;
  post_type: string;
  title: string;
  pathname: string;
  url_exists: boolean;
  visits: number;
}

interface ProviderState {
  hits: { path: string; post: string; type: string }[];
  reads: { pipe: string; params: Record<string, string>; status: number }[];
}

async function json(response: APIResponse, label: string, status = 200) {
  expect(response.status(), label + " HTTP status").toBe(status);
  return response.json();
}

async function publish(staff: Page, resource: Resource): Promise<Entry> {
  const type = resource === "posts" ? "post" : "page";
  const record = await json(
    await staff.request.post(admin + resource + "/", {
      data: {
        [resource]: [
          {
            title: "Harbor report " + type,
            slug: "harbor-report-" + type,
            status: "published",
            published_at: "2026-11-10T12:00:00Z",
            ...content(body[type]),
          },
        ],
      },
    }),
    "Publish " + type,
    201,
  );
  const { id, uuid, url, updated_at, title } = record[resource][0];
  expect(typeof id === "string" && id.length > 0, type + " Admin record ID").toBe(true);
  expect(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(uuid), type + " Admin UUID").toBe(
    true,
  );
  return { id, uuid, path: new URL(url).pathname, type, resource, updated_at, title };
}

async function visit(reader: Page, entry: Entry, analyticsOrigin: string) {
  const trackerPath = new URL("/v0/events", analyticsOrigin);
  const [event, document] = await Promise.all([
    reader.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.origin === trackerPath.origin &&
        url.pathname === trackerPath.pathname &&
        response.request().method() === "POST"
      );
    }),
    reader.goto(entry.path),
  ]);
  expect(document?.status(), entry.type + " permalink").toBe(200);
  expect(event.status(), entry.type + " tracker event").toBe(202);
  const html = (await document?.text()) ?? "";
  const trackingUuid = html.match(/\btb_post_uuid="([^"]+)"/)?.[1];
  assert(trackingUuid && trackingUuid !== "undefined", entry.type + " tracker UUID is present");
  expect(trackingUuid === entry.uuid, entry.type + " tracker UUID matches Admin").toBe(!worker);
  if (worker) {
    expect(html.includes(entry.uuid), entry.type + " HTML omits the preview UUID").toBe(false);
  }
  return trackingUuid;
}

function assertRow(rows: TopRow[], entry: Entry, live: boolean, label: string, visits: number) {
  const row = rows.find(({ pathname }) => pathname === entry.path);
  const observedUuid = changed && !live && entry.type === "post" ? missingUuid : row?.post_uuid;
  expect.soft(observedUuid === entry.uuid, label + " Admin UUID").toBe(true);
  expect.soft(row?.post_id === entry.id, label + " Admin record ID").toBe(true);
  expect(
    row && { title: row.title, type: row.post_type, live: row.url_exists, visits: row.visits },
    label,
  ).toEqual({ title: entry.title, type: entry.type, live, visits });
}

test("retains Admin identifiers in staff traffic reports after withdrawing a post and page", async () => {
  await withMemberPublication(
    async ({ page: staff, password, openViewer, analyticsOrigin }) => {
      assert(analyticsOrigin, "Expected a local analytics provider");
      const state = async (): Promise<ProviderState> => {
        const response = await fetch(analyticsOrigin + "/fixture");
        expect(response.status).toBe(200);
        return response.json();
      };
      const login = await staff.request.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(login.status(), "Staff session").toBe(201);
      const post = await publish(staff, "posts");
      const page = await publish(staff, "pages");
      const entries = [post, page];
      expect(post.uuid === page.uuid, "Distinct Admin UUIDs").toBe(false);
      const reader = await openViewer({
        timezoneId: "UTC",
        userAgent: "Mozilla/5.0 Chrome/144.0.0.0 Safari/537.36 ParityVisit-ReportUuid",
      });
      await reader.addInitScript("window.__GHOST_SYNTHETIC_MONITORING__ = true");
      await reader.clock.setFixedTime(new Date(date + "T12:00:00Z"));
      const providerPostUuid = await visit(reader, post, analyticsOrigin);
      const providerPageUuid = await visit(reader, page, analyticsOrigin);
      // A second visitor on the post makes a swapped report count observable.
      const second = await openViewer({
        timezoneId: "UTC",
        userAgent: "Mozilla/5.0 Chrome/144.0.0.0 Safari/537.36 ParityVisit-ReportUuidSecond",
      });
      await second.addInitScript("window.__GHOST_SYNTHETIC_MONITORING__ = true");
      await second.clock.setFixedTime(new Date(date + "T13:00:00Z"));
      const repeatUuid = await visit(second, post, analyticsOrigin);
      expect(repeatUuid === providerPostUuid, "Tracker UUID is stable across visitors").toBe(true);
      const { hits } = await state();
      expect(hits.map(({ type, path }) => [type, path])).toEqual([
        ["post", post.path],
        ["page", page.path],
        ["post", post.path],
      ]);
      expect(
        hits.every(({ path, post: tracked }) =>
          path === post.path ? tracked === providerPostUuid : tracked === providerPageUuid,
        ),
        "Provider event IDs agree with tracker HTML",
      ).toBe(true);

      const topPath = stats + "top-content/";
      const rankingPath = stats + "top-posts-views/";
      const countsPath = stats + "posts-visitor-counts/";
      const detailPath = stats + "posts/" + post.id + "/stats/";
      expect((await reader.request.get(topPath, { params: dates })).status()).toBe(403);
      expect(
        (
          await reader.request.post(countsPath, {
            data: { postUuids: entries.map(({ uuid }) => uuid) },
          })
        ).status(),
      ).toBe(403);

      const getStats = async (path: string, label: string, params?: Record<string, string>) =>
        (await json(await staff.request.get(path, { params }), label)).stats;
      for (const live of [true, false]) {
        const stateLabel = live ? "Published" : "Withdrawn";
        const rows: TopRow[] = await getStats(topPath, stateLabel + " top content", dates);
        expect(rows.map(({ pathname }) => pathname).sort()).toEqual([page.path, post.path].sort());
        for (const entry of entries) {
          const visits = entry.type === "post" ? 2 : 1;
          const label = stateLabel + " " + entry.type;
          assertRow(rows, entry, live, label + " unfiltered", visits);
          const filtered = await getStats(topPath, label + " UUID filter", {
            ...dates,
            post_uuid: entry.uuid,
          });
          expect(filtered.length, label + " UUID filter row count").toBe(1);
          assertRow(filtered, entry, live, label + " filtered", visits);
        }
        expect(
          await getStats(topPath, "Missing UUID filter", { ...dates, post_uuid: missingUuid }),
        ).toEqual([]);

        const counts = await json(
          await staff.request.post(countsPath, {
            data: { postUuids: [post.uuid, page.uuid, missingUuid] },
          }),
          stateLabel + " visitor counts",
        );
        const totals = counts.stats[0]?.data?.visitor_counts;
        expect(
          totals?.[post.uuid] === 2 &&
            totals?.[page.uuid] === 1 &&
            Object.keys(totals).length === 2,
          stateLabel + " batch counts are keyed by the requested Admin UUIDs",
        ).toBe(true);

        const ranking = await getStats(rankingPath, stateLabel + " post ranking", dates);
        const rank = ranking.find(({ post_id }: { post_id: string }) => post_id === post.id);
        if (live) expect(rank?.views, "Published post ranking views").toBe(2);
        else expect(rank, "Withdrawn post absent from the ranking").toBeUndefined();
        expect(
          ranking.some(({ post_id }: { post_id: string }) => post_id === page.id),
          stateLabel + " post ranking excludes the page",
        ).toBe(false);
        const detail = await getStats(detailPath, stateLabel + " single post statistics");
        expect(detail.length, stateLabel + " single post statistics row count").toBe(live ? 1 : 0);
        if (live) {
          expect(detail[0].id === post.id, "Single post report Admin record ID").toBe(true);
          expect(detail[0].visitors, "Single post historical visitors").toBe(2);
          for (const entry of entries) {
            const result = await json(
              await staff.request.put(admin + entry.resource + "/" + entry.id + "/", {
                data: { [entry.resource]: [{ updated_at: entry.updated_at, status: "draft" }] },
              }),
              "Withdraw " + entry.type,
            );
            const [draft] = result[entry.resource];
            expect(draft.status, entry.type + " status after withdrawal").toBe("draft");
            expect(draft.uuid === entry.uuid, entry.type + " draft keeps its UUID").toBe(true);
            expect(
              (await reader.request.get(entry.path)).status(),
              entry.type + " withdrawn permalink",
            ).toBe(404);
            // Use a fresh preview URL to avoid a cached redirect to the old permalink.
            const preview = await reader
              .goto("/p/" + entry.uuid + "/?member_status=free")
              .catch(() => {
                throw new Error(entry.type + " draft preview navigation failed");
              });
            assert(preview, entry.type + " draft preview document is present");
            expect(preview.status(), entry.type + " saved draft preview").toBe(200);
            const html = await preview.text();
            expect(html.includes(body[entry.type]), entry.type + " preview text").toBe(true);
            expect(
              html.includes("ghost-stats.min.js"),
              entry.type + " preview tracker absent",
            ).toBe(false);
          }
        }
      }
      const final = await state();
      expect(final.hits.length, "Only published page loads created analytics events").toBe(3);
      for (const uuid of [providerPostUuid, providerPageUuid]) {
        expect(
          final.reads.some(
            ({ pipe, params, status }) =>
              pipe.startsWith("api_top_pages") &&
              params.date_to === date &&
              params.post_uuid === uuid &&
              status === 200,
          ),
          "Top-content requested each tracking UUID from the provider",
        ).toBe(true);
      }
      expect(
        final.reads.some(
          ({ pipe, params, status }) =>
            pipe.startsWith("api_post_visitor_counts") &&
            status === 200 &&
            [providerPostUuid, providerPageUuid].every((uuid) =>
              params.post_uuids?.split(",").includes(uuid),
            ),
        ),
        "Visitor counts requested both tracking UUIDs from the provider",
      ).toBe(true);
      if (worker) {
        expect(
          final.reads.some(({ params }) =>
            Object.values(params).some((value) => entries.some(({ uuid }) => value.includes(uuid))),
          ),
          "Worker never sends preview UUIDs in provider report queries",
        ).toBe(false);
      }
    },
    { port: 2690, analytics: true },
  );
});

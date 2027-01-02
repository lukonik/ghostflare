import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, followLink, identity, openPage, requestLink, worker } from "../member-helpers";
import { staffGhostPublication } from "../staff-ghost-target";
import { startMailCapture } from "../staff-mail";
import { workerPublication } from "../worker-target";

const mode = import.meta.env.MODE;
const missing = worker && mode !== "strict";
const first = "000000000000000000000001";
const second = "000000000000000000000002";
const email = "reader@example.test";
const noFollow = { maxRedirects: 0 };

test("Recommendation clicks distinguish a guest from a signed-in free reader", async () => {
  const mail = worker ? await startMailCapture() : undefined;
  try {
    const site = mail
      ? await workerPublication({
          STAFF_MAIL_URL: mail.url,
          DEFAULT_EMAIL_ADDRESS: "test@example.com",
        })
      : staffGhostPublication(28351);
    try {
      if ("start" in site) site.start();
      const { origin } = site;
      const browser = await chromium.launch({ channel: "chrome" });
      try {
        const guest = await openPage(browser, origin);
        const reader = await openPage(browser, origin);
        const { name, site: blogTitle } = fixture;
        const setup = await guest.request.post(admin + "authentication/setup/", {
          ...noFollow,
          data: { setup: [{ name, blogTitle, email: fixture.email, password: randomUUID() }] },
        });
        expect(setup.status()).toBe(201);
        const home = await guest.request.get("/", noFollow);
        const key = (await home.text()).match(/data-key="([a-f0-9]+)"/)?.[1];
        assert(key);
        const sql = async (...commands: string[]) => {
          if ("db" in site)
            await site.db.batch(commands.map((command) => site.db.prepare(command)));
          else site.fixtureSql(commands.join("; "));
        };
        await sql(`INSERT INTO recommendations (id, title, url, created_at) VALUES
          ('${first}', 'Beacon', 'https://beacon.example.test', '2025-01-02 00:00:00'),
          ('${second}', 'Quay', 'https://quay.example.test', '2025-01-01 00:00:00')`);
        const directory = await guest.request.get("/ghost/api/content/recommendations/", {
          ...noFollow,
          params: { key },
          headers: { "Content-Type": "application/json" },
        });
        expect(directory.status()).toBe(200);
        expect((await directory.json()).recommendations).toMatchObject([
          { id: first, title: "Beacon" },
          { id: second, title: "Quay" },
        ]);

        await reader.goto("/");
        await requestLink(reader, "signup", email);
        await followLink(reader, "mailUrl" in site ? site.mailUrl : mail!.url, "signup", 1, email);
        await identity(guest, false);
        const uuid = await identity(reader, true, email);
        assert.match(uuid, /^[a-f0-9-]+$/i);

        const members = worker ? "member_profile" : "members";

        // Ghost's disposable fixture executes SQL without returning rows. Use
        // the same CHECK constraints in both databases. Every click must be on
        // Beacon and attributed to the expected viewer, leaving Quay untouched.
        async function events(guestCount: number, readerCount: number, mutate = false) {
          const total = guestCount + readerCount;
          const matched = `count(CASE WHEN recommendation_id = '${first}' AND member_id =
            (SELECT id FROM ${members} WHERE uuid = '${uuid}') THEN 1 END)`;
          const check = "click_check_" + total;
          await sql(
            `CREATE TABLE ${check} (
              total INTEGER CHECK(total = ${total}),
              guests INTEGER CHECK(guests = ${guestCount}),
              readers INTEGER CHECK(readers = ${readerCount}),
              subscriptions INTEGER CHECK(subscriptions = 0))`,
            `INSERT INTO ${check} SELECT
              count(*) + ${Number(mutate && mode === "changed-count")},
              count(CASE WHEN recommendation_id = '${first}' AND member_id IS NULL THEN 1 END),
              ${mutate && mode === "changed-reader" ? "1 - " : ""}${matched},
              (SELECT count(*) FROM recommendation_subscribe_events)
            FROM recommendation_click_events`,
            "DROP TABLE " + check,
          );
        }
        await events(0, 0).catch(() => {
          throw new Error("Initial event check failed");
        });
        for (const [actor, page] of [
          ["Guest", guest],
          ["Reader", reader],
        ] as const) {
          const result = await page.request.post(
            "/members/api/recommendations/" + first + "/clicked/",
            {
              ...noFollow,
              data: {},
            },
          );
          expect.soft(result.status(), actor + " clicked status").toBe(missing ? 404 : 204);
          expect((await result.body()).length, actor + " empty body").toBe(0);
          expect(result.headers().location).toBeUndefined();
          const snapshot = events(
            missing ? 0 : 1,
            actor === "Reader" && !missing ? 1 : 0,
            actor === "Reader",
          );
          // Give each failed storage check its own diagnostic, even when both
          // requests miss the route and fail on the same SQL statement.
          const outcome = await snapshot.catch((error: unknown) => {
            const constraint = String(error).match(/CHECK constraint failed: (\w+ = \d+)/);
            if (!constraint) throw new Error(actor + " event check failed");
            return constraint[1];
          });
          expect.soft(outcome, actor + " click attribution").toBeUndefined();
        }
      } finally {
        await browser.close();
      }
    } finally {
      await site.stop();
    }
  } finally {
    await mail?.stop();
  }
});

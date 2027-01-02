import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import {
  admin,
  followLink,
  identity,
  openPage,
  requestLink,
  signOut,
  worker,
} from "../member-helpers";
import { staffGhostPublication } from "../staff-ghost-target";
import { startMailCapture } from "../staff-mail";
import { workerPublication } from "../worker-target";

const mode = import.meta.env.MODE;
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
        const directory = async () => {
          const response = await guest.request.get("/ghost/api/content/recommendations/", {
            ...noFollow,
            params: { key },
            headers: { "Content-Type": "application/json" },
          });
          expect(response.status()).toBe(200);
          return response.json();
        };
        const before = await directory();
        expect(before.recommendations).toMatchObject([
          { id: first, title: "Beacon" },
          { id: second, title: "Quay" },
        ]);

        await reader.goto("/");
        await requestLink(reader, "signup", email);
        const mailbox = "mailUrl" in site ? site.mailUrl : mail!.url;
        await followLink(reader, mailbox, "signup", 1, email);
        await identity(guest, false);
        const uuid = await identity(reader, true, email);
        assert.match(uuid, /^[a-f0-9-]+$/i);

        const members = worker ? "member_profile" : "members";

        // Ghost's disposable fixture executes SQL without returning rows. Use
        // the same CHECK constraints in both databases. Every click must be on
        // Beacon and attributed to the expected viewer, leaving Quay untouched.
        let snapshotNumber = 0;
        async function events(guestCount: number, readerCount: number, mutate = false) {
          const total = guestCount + readerCount;
          const expected = mutate && mode === "changed-reader" ? randomUUID() : uuid;
          const matched = `count(CASE WHEN recommendation_id = '${first}' AND member_id =
            (SELECT id FROM ${members} WHERE uuid = '${expected}') THEN 1 END)`;
          const check = "click_check_" + ++snapshotNumber;
          await sql(
            `CREATE TABLE ${check} (
              total INTEGER CHECK(total = ${total}),
              guests INTEGER CHECK(guests = ${guestCount}),
              readers INTEGER CHECK(readers = ${readerCount}),
              subscriptions INTEGER CHECK(subscriptions = 0))`,
            `INSERT INTO ${check} SELECT
              count(*) + ${Number(mutate && mode === "changed-count")},
              count(CASE WHEN recommendation_id = '${first}' AND member_id IS NULL THEN 1 END),
              ${matched},
              (SELECT count(*) FROM recommendation_subscribe_events)
            FROM recommendation_click_events`,
            "DROP TABLE " + check,
          );
        }
        await events(0, 0).catch(() => {
          throw new Error("Initial event check failed");
        });
        async function click(
          actor: string,
          page: typeof reader,
          guests: number,
          readers: number,
          data: Record<string, unknown> = {},
        ) {
          const result = await page.request.post(
            "/members/api/recommendations/" + first + "/clicked/",
            {
              ...noFollow,
              data,
            },
          );
          expect.soft(result.status(), actor + " clicked status").toBe(204);
          expect((await result.body()).length, actor + " empty body").toBe(0);
          expect(result.headers().location).toBeUndefined();
          const snapshot = events(guests, readers, actor === "Reader");
          // Give each failed storage check its own diagnostic, even when both
          // requests miss the route and fail on the same SQL statement.
          const outcome = await snapshot.catch((error: unknown) => {
            const constraint = String(error).match(/CHECK constraint failed: (\w+ = \d+)/);
            if (!constraint) throw new Error(actor + " event check failed");
            return constraint[1];
          });
          expect.soft(outcome, actor + " click attribution").toBeUndefined();
        }
        await click("Guest", guest, 1, 0);
        await click("Reader", reader, 1, 1);

        const unknown = "000000000000000000000003";
        for (const [id, expected] of [
          [
            unknown,
            {
              status: 404,
              type: "NotFoundError",
              message: "Recommendation with id " + unknown + " not found",
              context: null,
            },
          ],
          [
            "not-an-id",
            {
              status: 422,
              type: "ValidationError",
              message: "Validation (matches) failed for id",
              context: "undefined.id",
            },
          ],
        ] as const) {
          const result = await reader.request.post(
            "/members/api/recommendations/" + id + "/clicked/",
            {
              ...noFollow,
              data: {},
            },
          );
          expect(result.headers().location).toBeUndefined();
          const { type, message, context } = (await result.json()).errors[0];
          expect({ status: result.status(), type, message, context }).toEqual(expected);
          await events(1, 1).catch(() => {
            throw new Error("Missing recommendation changed events");
          });
        }

        const peer = await openPage(browser, origin);
        await peer.goto("/");
        await requestLink(peer, "signup");
        await followLink(peer, mailbox, "signup", 2);
        const other = await identity(peer, true);
        assert(other && other !== uuid);
        const fields = { member_id: other, member: { uuid: other } };
        await click("Reader with other member fields", reader, 1, 2, fields);
        await signOut(reader);
        await click("Signed-out reader", reader, 2, 2, fields);
        expect(await directory()).toEqual(before);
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

import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, followLink, identity, openPage, requestLink, worker } from "../member-helpers";
import { staffGhostPublication } from "../staff-ghost-target";
import { startMailCapture } from "../staff-mail";
import { workerPublication } from "../worker-target";

const mode = import.meta.env.MODE;
const gap = worker && mode !== "strict";
const cache = "no-cache, private, no-store, must-revalidate";
const first = "000000000000000000000001";
const second = "000000000000000000000002";
const email = "reader@example.test";
const noFollow = { maxRedirects: 0 };

test("A single escaped ID character preserves recommendation click attribution", async () => {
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
          else {
            // Allow a concurrent Ghost write to finish before checking the snapshot.
            site.fixtureSql("PRAGMA busy_timeout = 5000; " + commands.join("; "));
          }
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

          const matched = `count(CASE WHEN recommendation_id = '${first}' AND member_id =
            (SELECT id FROM ${members} WHERE uuid = '${uuid}') THEN 1 END)`;
          const check = "click_check_" + ++snapshotNumber;
          await sql(
            `CREATE TABLE ${check} (
              peer INTEGER CHECK(peer = 0),
              subscriptions INTEGER CHECK(subscriptions = 0),
              total INTEGER CHECK(total = ${total}),
              guests INTEGER CHECK(guests = ${guestCount}),
              readers INTEGER CHECK(readers = ${readerCount}))`,
            `INSERT INTO ${check} SELECT
              count(CASE WHEN recommendation_id = '${second}' THEN 1 END),
              (SELECT count(*) FROM recommendation_subscribe_events),
              count(*) + ${Number(mutate && mode === "changed-count")},
              count(CASE WHEN recommendation_id = '${first}' AND member_id IS NULL THEN 1 END),
              ${matched}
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
          id: string,
        ) {
          const path = `/members/api/recommendations/${id}/clicked/`;
          const result = await page.request.post(path, {
            ...noFollow,
            headers: { Origin: origin },
            data: {},
          });

          expect(result.url()).toBe(origin + path);
          expect(result.headers().location).toBeUndefined();
          const mutate = actor === "Reader encoded";
          const escaped = id !== first;
          const refused = gap && escaped;
          const response = {
            status: result.status(),
            cache: result.headers()["cache-control"],
            empty: (await result.body()).length === 0,
          };
          expect
            .soft(
              mutate && mode === "changed-status" ? { ...response, status: 205 } : response,
              actor + " status",
            )
            .toEqual({
              status: refused ? 422 : 204,
              cache: gap && !escaped ? cache : cache + ", max-stale=0, post-check=0, pre-check=0",
              empty: !refused,
            });
          if (result.status() === 422) {
            const { errors } = await result.json();
            expect(errors).toMatchObject([
              {
                type: "ValidationError",
                message: "Validation (matches) failed for id",
                context: "undefined.id",
              },
            ]);
          }
          // Report each storage mismatch even if an earlier click was refused.
          const outcome = await events(guests, readers, mutate).catch((error: unknown) => {
            const constraint = String(error).match(/CHECK constraint failed: (\w+ = \d+)/);
            if (!constraint) throw new Error(actor + " event check failed");
            return constraint[1];
          });
          expect.soft(outcome, actor + " attribution").toBeUndefined();
          expect(await directory()).toEqual(before);
        }
        const encoded = first.slice(0, -1) + "%31";
        expect(decodeURIComponent(encoded)).toBe(first);
        await click("Guest canonical", guest, 1, 0, first);
        await click("Guest encoded", guest, gap ? 1 : 2, 0, encoded);
        await click("Reader canonical", reader, gap ? 1 : 2, 1, first);
        await click("Reader encoded", reader, gap ? 1 : 2, gap ? 1 : 2, encoded);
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

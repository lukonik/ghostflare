import { randomUUID } from "node:crypto";
import { chromium, type Page } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import type { AdminPost } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, openPage, worker } from "../member-helpers";
import { disposableGhost } from "../target";

const changed = import.meta.env.MODE === "changed";

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/editor-draft-slugs/${worker ? "worker" : "ghost"}-${scene}.png`,
    animations: "disabled",
  });
}

test("Draft title edits follow automatic URLs and preserve custom URLs through publication", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(31061);
  try {
    if ("start" in site) site.start();
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const staff = await openPage(browser, site.origin);
      const reader = await openPage(browser, site.origin);
      const { email, name, site: blogTitle } = fixture;
      const password = randomUUID();
      const setup = await staff.request.post(admin + "authentication/setup/", {
        data: { setup: [{ blogTitle, name, email, password }] },
      });
      expect(setup.status()).toBe(201);
      const login = await staff.request.post(admin + "session/", {
        data: { username: email, password },
      });
      expect(login.status()).toBe(201);

      for (const type of ["page", "post"] as const) {
        const kind = type + "s";
        const endpoint = admin + kind + "/";
        async function create(title: string, slug?: string) {
          const result = await staff.request.post(endpoint, {
            data: { [kind]: [{ title, slug, lexical: content(fixture.body).lexical }] },
          });
          expect(result.status()).toBe(201);
          const [draft]: AdminPost[] = (await result.json())[kind];
          expect(draft).toMatchObject({ title, status: "draft" });
          return draft;
        }
        async function read(id: string): Promise<AdminPost> {
          const result = await staff.request.get(endpoint + id + "/");
          expect(result.status()).toBe(200);
          return (await result.json())[kind][0];
        }
        const occupied = type + "-crossing";
        const occupant = await create(type + " Crossing");
        expect(occupant.slug).toBe(occupied);
        for (const [scenario, destination, expected] of [
          ["free", "Harbor", type + "-harbor"],
          ["occupied", "Crossing", occupied + "-2"],
          ["custom", "Station", type + "-timetable"],
          ["unavailable", "Terminal", type + "-old-terminal"],
        ] as const) {
          const title = type + " " + destination;
          const custom = scenario === "custom";
          const draft = await create(type + " Old " + destination, custom ? expected : undefined);
          expect(draft.slug).toBe(custom ? expected : type + "-old-" + destination.toLowerCase());
          const path = endpoint + draft.id + "/";
          const editor = "/ghost/#/editor/" + type + "/" + draft.id + "/";
          const input = staff.getByTestId("editor-title-input");
          await staff.goto(editor);
          await staff.getByTestId("editor-body").getByText(fixture.body, { exact: true }).waitFor();
          expect(await input.inputValue()).toBe(draft.title);
          const failedLookups: string[] = [];
          if (scenario === "unavailable") {
            await staff.route("**/slugs/**", (route) => {
              failedLookups.push(new URL(route.request().url()).pathname);
              return route.fulfill({
                status: 500,
                json: { errors: [{ message: "Slug unavailable", type: "InternalServerError" }] },
              });
            });
          }
          async function rename(next: string, slug: string) {
            const saving = staff.waitForResponse(
              (r) =>
                new URL(r.url()).pathname === path &&
                r.request().method() === "PUT" &&
                r.request().postDataJSON()[kind][0].title === next,
            );
            await input.fill(next);
            await input.press("ControlOrMeta+s");
            const save = await saving;
            expect(save.status()).toBe(200);
            const sent = save.request().postDataJSON()[kind][0];
            const supplied =
              changed && type === "page" && scenario === "occupied" ? occupied : sent.slug;
            expect(supplied, next + " editor PUT").toBe(slug);
            const saved = { id: draft.id, title: next, slug, status: "draft" };
            expect((await save.json())[kind][0]).toMatchObject(saved);
            expect(await read(draft.id)).toMatchObject(saved);
            return saved;
          }
          // A matching title midway through the edit must not relinquish a custom address.
          if (custom) await rename(type + " Timetable", expected);
          let saved = await rename(title, expected);
          if (scenario === "unavailable") {
            expect(failedLookups).toContain(
              admin + "slugs/post/" + type + "-terminal/" + draft.id + "/",
            );
            await staff.unroute("**/slugs/**");
            // Save only a paragraph. The failed lookup must be retried for the same title.
            const body = staff.getByTestId("editor-body").getByRole("textbox").first();
            await body.click();
            await body.press("End");
            await body.press("Enter");
            await staff.keyboard.type("Boarding starts at six.");
            const retry = staff.waitForResponse(
              (r) => new URL(r.url()).pathname === path && r.request().method() === "PUT",
            );
            await staff.keyboard.press("ControlOrMeta+s");
            expect((await retry).status()).toBe(200);
            const retried = await read(draft.id);
            expect(retried).toMatchObject({ title, slug: type + "-terminal" });
            expect(retried.lexical).toContain("Boarding starts at six.");
          }
          if (scenario === "occupied" || scenario === "unavailable") {
            // A suffix or lookup failure does not turn a derived address into a custom one.
            await rename(title + " North", type + "-" + destination.toLowerCase() + "-north");
            if (scenario === "unavailable") {
              let malformed = false;
              await staff.route("**/slugs/**", (route) => {
                malformed = true;
                return route.fulfill({ json: { slugs: [{ slug: type === "page" ? "   " : 42 }] } });
              });
              saved = await rename(title, type + "-terminal-north");
              expect(malformed).toBe(true);
              await staff.unroute("**/slugs/**");
            } else {
              await rename(title, expected);
            }
          }
          async function reopen() {
            await staff.reload();
            await staff
              .getByTestId("editor-body")
              .getByText(fixture.body, { exact: true })
              .waitFor();
            expect(await input.inputValue()).toBe(title);
          }
          if (scenario === "occupied") {
            // On reload Ghost infers ownership again from the title and saved URL.
            await reopen();
            await rename(title + " East", expected);
            await rename(title, expected);
          }
          await reopen();
          await capture(staff, type + "-" + scenario + "-draft");
          await staff.getByRole("button", { name: "Publish", exact: true }).click();
          await staff.getByTestId("publish-continue").click();
          await staff.getByTestId("publish-confirm").click();
          await staff.waitForURL((url) => url.hash.replace(/\/$/, "") === "#/" + kind);
          const published = await read(draft.id);
          expect(published).toMatchObject({
            ...saved,
            status: "published",
            url: site.origin + "/" + saved.slug + "/",
          });
          expect((await reader.goto("/" + saved.slug + "/"))?.status()).toBe(200);
          await reader.getByRole("heading", { level: 1, name: title, exact: true }).waitFor();
          await reader.getByText(fixture.body, { exact: true }).first().waitFor();
          if (scenario === "unavailable")
            await reader.getByText("Boarding starts at six.", { exact: true }).first().waitFor();
          expect(reader.url()).toBe(published.url);
          await capture(reader, type + "-" + scenario + "-public");
        }
        expect(await read(occupant.id)).toMatchObject({
          id: occupant.id,
          title: occupant.title,
          slug: occupied,
          status: "draft",
        });
      }
    } finally {
      await browser.close();
    }
  } finally {
    await site.stop();
  }
});

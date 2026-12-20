import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, openPage, worker } from "../member-helpers";
import { publication } from "../target";

test("An HTML page stays editable and a second reader loses its cached copies", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication({}, true)
    : publication(undefined, 2384);
  const { origin } = target;
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    if ("start" in target) target.start?.();
    const other = "reader" in target ? target.reader : null;
    if (worker) assert(other, "A separate reader Worker must be running");
    const read = (path: string) =>
      other ? other.fetch(origin + path) : fetch(origin + path, { redirect: "manual" });
    const page = await openPage(browser, origin);
    const staff = page.request;
    const { name, email, site } = fixture;
    const password = randomUUID();
    expect(
      (
        await staff.post(admin + "authentication/setup/", {
          data: { setup: [{ blogTitle: site, name, email, password }] },
        })
      ).status(),
    ).toBe(201);
    expect(
      (await staff.post(admin + "session/", { data: { username: email, password } })).status(),
    ).toBe(201);
    const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
    assert(key, "Missing public key");
    const title = "Port timetable";
    const text = "Summer crossings start in June.";
    const html = "<p>" + text + "</p>";
    const pages = admin + "pages/";
    const source = "?source=html&formats=mobiledoc,lexical,html";
    const data = (record: object) => ({ data: { pages: [record] } });
    const create = await staff.post(pages + source, data({ title, html }));
    expect(create.status()).toBe(201);
    let [record] = (await create.json()).pages;
    const path = pages + record.id + "/";
    expect(new URL(create.headers().location, origin).pathname).toBe(path);
    expect(record).toMatchObject({ html, mobiledoc: null, slug: "port-timetable" });
    expect(JSON.parse(record.lexical).root.children).toMatchObject([
      { type: "paragraph", children: [{ type: "extended-text", text }] },
    ]);
    if (worker) {
      // Never publish an empty or partially converted document.
      const unsupported = { html: html + "<table></table>", status: "published" };
      expect(
        (await staff.post(pages + source, data({ ...unsupported, title: "Discarded" }))).status(),
      ).toBe(422);
      expect(
        (
          await staff.put(path + source, data({ ...unsupported, updated_at: record.updated_at }))
        ).status(),
      ).toBe(422);
      expect((await read("/discarded/")).status).toBe(404);
      expect((await (await staff.get(path)).json()).pages[0].updated_at).toBe(record.updated_at);
    }
    await page.goto("/ghost/#/editor/page/" + record.id + "/");
    await page.getByTestId("editor-body").getByText(text, { exact: true }).waitFor();
    await page.getByTestId("settings-menu-toggle").click();
    await page.getByTestId("settings-show-title-toggle").click();
    await expect
      .poll(
        async () => {
          [record] = (await (await staff.get(path + "?formats=lexical,html")).json()).pages;
          return record.show_title_and_feature_image;
        },
        { timeout: 12000 },
      )
      .toBe(false);
    expect(record.html).toBe(html);
    const api = "/ghost/api/content/pages/";
    const paths = [
      "/port-timetable/",
      api + "?key=" + key,
      api + "slug/port-timetable/?key=" + key,
      api + record.id + "/?key=" + key,
    ];
    for (const state of ["public", "members", "draft"]) {
      const change =
        state === "draft" ? { status: "draft" } : { status: "published", visibility: state };
      const update = await staff.put(path, data({ ...change, updated_at: record.updated_at }));
      expect(update.status()).toBe(200);
      [record] = (await update.json()).pages;
      expect(record.show_title_and_feature_image).toBe(false);
      for (const warm of [false, true]) {
        for (const [index, surface] of paths.entries()) {
          const response = await read(surface);
          const status = state === "draft" && index !== 1 ? 404 : 200;
          expect(response.status).toBe(status);
          if (worker && status === 200)
            expect(response.headers.get("x-ghostflare-cache")).toBe(warm ? "HIT" : "MISS");
          const raw = await response.text();
          expect(raw.includes(title), state + " title on surface " + index).toBe(state !== "draft");
          expect(raw.includes(text), state + " body on surface " + index).toBe(state === "public");
        }
      }
    }
  } finally {
    try {
      await browser.close();
    } finally {
      await target.stop?.();
    }
  }
});

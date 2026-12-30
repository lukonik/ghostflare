import { randomUUID } from "node:crypto";
import { chromium, type APIRequestContext } from "playwright";
import { expect, test } from "vitest";
import { staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, openPage, worker } from "../member-helpers";
import { publication } from "../target";
import { archive, readUploadedTheme, themeApi, themes } from "../theme-helpers";
import { workerPublication } from "../worker-target";

const mode = import.meta.env.MODE;
const noFollow = { maxRedirects: 0 };
// Only the diagnostic replay uses the Worker's observed missing route.
const missing = worker && mode !== "strict";

async function installed(api: APIRequestContext, active: string) {
  const list = await api.get(themes, noFollow);
  expect(list.status()).toBe(200);
  const entries: { name: string; active: boolean }[] = (await list.json()).themes;
  expect(entries.filter((entry) => entry.active)).toMatchObject([{ name: active }]);
  for (const entry of entries) expect(entry.active, entry.name).toBe(entry.name === active);
  const current = await api.get(themes + "active/", noFollow);
  expect(current.status()).toBe(200);
  expect((await current.json()).themes).toMatchObject([{ name: active, active: true }]);
  return entries.map((entry) => entry.name).sort();
}

test("Deleting inactive bay twice leaves port active for anonymous readers", async () => {
  const target = worker ? await workerPublication() : publication(undefined, 28384);
  try {
    if ("start" in target) target.start?.();
    const { origin } = target;
    await using browser = await chromium.launch({ channel: "chrome" });
    const staff = await openPage(browser, origin);
    const reader = await openPage(browser, origin);
    const api = staff.request;
    const password = randomUUID();
    const { name, email, site } = fixture;
    const setup = await api.post(admin + "authentication/setup/", {
      data: { setup: [{ name, email, password, blogTitle: site }] },
    });
    expect(setup.status()).toBe(201);
    await staffLogin(staff, email, password);
    // Preserve each engine's bundled themes and compare the full list after every change.
    const names = await installed(api, "source");
    expect(names).not.toContain("bay");
    expect(names).not.toContain("port");
    expect((await reader.goto("/"))?.status()).toBe(200);
    expect(await reader.title()).toBe(site);
    expect(await reader.locator("#gh-navigation .gh-navigation-logo").isVisible()).toBe(true);

    const { upload, activate } = themeApi(staff);
    const uploads = [
      ["bay", "Sunrise"],
      ["port", "Noon"],
    ] as const;
    for (const [theme, label] of uploads) {
      const response = await upload(archive(theme, label));
      expect(response.status()).toBe(200);
      expect((await response.json()).themes).toMatchObject([{ name: theme, active: false }]);
      await activate(theme);
      names.push(theme);
      expect(await installed(api, theme)).toEqual(names.sort());
      await readUploadedTheme(reader, origin + "/", label + " · " + site);
    }

    const retained = missing ? names : names.filter((name) => name !== "bay");
    for (const attempt of ["first", "repeat"]) {
      const response = await api.delete(themes + "bay/", noFollow);
      const body = await response.text();
      const result = {
        status: response.status(),
        invalidate: response.headers()["x-cache-invalidate"],
        body:
          response.headers()["content-type"]?.includes("application/json") && body
            ? JSON.parse(body).errors?.map((error: { type: string }) => error.type)
            : body,
      };
      const listed = await installed(api, "port");
      await readUploadedTheme(reader, origin + "/", "Noon · " + site);
      const expected = missing
        ? { status: 404, invalidate: undefined, body: "" }
        : attempt === "first"
          ? { status: 204, invalidate: "/*", body: "" }
          : { status: 404, invalidate: undefined, body: ["NotFoundError"] };
      const observed = mode === "changed-response" ? { ...result, status: 599 } : result;
      const membership =
        mode !== "changed-list"
          ? listed
          : listed.includes("bay")
            ? listed.filter((name) => name !== "bay")
            : [...listed, "bay"].sort();
      expect.soft(observed, attempt + " deletion").toStrictEqual(expected);
      expect.soft(membership, attempt + " list after deletion").toEqual(retained);
    }
  } finally {
    await target.stop?.();
  }
});

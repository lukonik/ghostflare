import type { APIResponse, Page } from "playwright";
import { expect, test } from "vitest";
import { setupDiscussion } from "../comment-fixture";
import { fixture } from "../fixture";
import { withMemberPublication, worker } from "../member-helpers";
import { themes } from "../theme-helpers";

const missing = worker && import.meta.env.MODE !== "strict";
const noFollow = { maxRedirects: 0 };
const activate = themes + "casper/activate/";

interface Entry {
  name: string;
  active: boolean;
  package: { name: string; version: string };
}

function summarize(entries: Entry[]) {
  return entries
    .map(({ name, active, package: pkg }) => ({
      name,
      active,
      package: pkg.name,
      version: pkg.version,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function entries(response: APIResponse) {
  expect(response.status()).toBe(200);
  return summarize((await response.json()).themes);
}

// Runtime manifests observed on the stock publication. Gitlink objects and ZIP fixtures are separate.
function expected(active: "source" | "casper") {
  const source = {
    name: "source",
    package: "source",
    version: "1.7.7",
    active: active === "source",
  };
  const casper = {
    name: "casper",
    package: "casper",
    version: "5.12.5",
    active: active === "casper",
  };
  return {
    list: missing ? [source] : [casper, source],
    current: [active === "source" ? source : casper],
    source: source.active,
    casper: casper.active,
    asset: missing
      ? expect.stringMatching(/^\/assets\/inter-latin-wght-normal-[\w-]+\.woff2$/)
      : "/assets/built/screen.css",
  };
}

async function inspect(staff: Page, reader: Page, origin: string, phase: string) {
  const list = await entries(await staff.request.get(themes, noFollow));
  const current = await entries(await staff.request.get(themes + "active/", noFollow));
  console.log(phase, JSON.stringify({ list, current }));
  const page = await reader.goto("/", { waitUntil: "domcontentloaded" });
  expect(page?.status()).toBe(200);
  expect(page?.url()).toBe(origin + "/");
  await reader.getByText(fixture.title, { exact: true }).first().waitFor();
  const source = await reader.locator("#gh-navigation .gh-navigation-logo").isVisible();
  const casper = (await reader.locator("#gh-head .gh-head-logo").count()) === 1;
  expect(
    (
      await reader.locator("#gh-navigation .gh-navigation-logo, #gh-head .gh-head-logo").innerText()
    ).trim(),
  ).toBe(fixture.site);
  // Source on the Worker inlines its CSS. Inspect its local font instead of inventing a CSS URL.
  const stylesheet = reader.locator('link[rel="stylesheet"][href*="built/screen.css"]');
  const inline = (await stylesheet.count()) === 0;

  const asset = inline ? reader.locator('link[rel="preload"][as="font"]') : stylesheet;
  const url = new URL(await asset.first().evaluate((node: HTMLLinkElement) => node.href));
  expect(url.origin).toBe(origin);
  expect(url.username + url.password).toBe("");
  const response = await reader.request.get(url.href, noFollow);
  const bytes = await response.body();
  console.log(
    phase,
    JSON.stringify({
      source,
      casper,
      asset: url.pathname,
      status: response.status(),
      mime: response.headers()["content-type"],
      length: bytes.length,
    }),
  );
  expect(response.status()).toBe(200);
  expect(bytes.length).toBeGreaterThan(0);
  if (inline) {
    expect(response.headers()["content-type"]).toContain("font/woff2");
    expect(bytes.subarray(0, 4).toString()).toBe("wOF2");
  } else {
    expect(response.headers()["content-type"]).toContain("text/css");
    expect(bytes.toString()).toContain(casper ? ".gh-head-logo" : ".gh-navigation-logo");
  }
  return { list, current, source, casper, asset: url.pathname };
}

test("Owner tries bundled Casper before uploading a theme", async () => {
  await withMemberPublication(
    async ({ origin, page, password, openViewer }) => {
      await setupDiscussion(page, origin, password);
      const reader = await openViewer();
      const before = await inspect(page, reader, origin, "Default");
      const copied = structuredClone(before);
      if (import.meta.env.MODE === "changed") copied.list[0].version = "0.0.0";
      expect.soft(copied, "Initial bundled versions and Source").toEqual(expected("source"));

      const guest = await reader.request.put(activate, noFollow);
      expect(guest.status()).toBe(403);
      const denied = await inspect(page, reader, origin, "After guest");
      expect(denied).toEqual(before);
      const response = await page.request.put(activate, noFollow);
      const data = await response.json();
      const outcome = {
        status: response.status(),
        body: response.ok()
          ? summarize(data.themes)
          : data.errors.map(({ type, message }: { type: string; message: string }) => ({
              type,
              message,
            })),
      };
      console.log("Owner", JSON.stringify(outcome));
      const observed = { ...outcome };
      if (import.meta.env.MODE === "changed-activation") observed.status = 409;
      expect.soft(observed, "Owner activation").toEqual(
        missing
          ? {
              status: 422,
              body: [
                {
                  type: "ValidationError",
                  message:
                    "casper cannot be activated because it was not found in the theme directory.",
                },
              ],
            }
          : { status: 200, body: expected("casper").current },
      );
      const after = await inspect(page, reader, origin, "After Owner");
      const repeated = await inspect(page, reader, origin, "Repeated");
      expect(repeated).toEqual(after);
      expect
        .soft(after, "Theme after Owner request")
        .toEqual(expected(missing ? "source" : "casper"));
      if (missing) expect(after).toEqual(before);
    },
    { port: 28617 },
  );
});

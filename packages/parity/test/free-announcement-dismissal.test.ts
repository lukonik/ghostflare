import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { APIResponse, Page, Response } from "playwright";
import { assert, expect, test } from "vitest";
import { readerEmail, readerName, settings, signInReader, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { identity, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";

const mode = import.meta.env.MODE;
// The Worker accepts the PUT but drops the fields. Keep probing both readers and
// the public markup, without treating a missing client as a successful dismissal.
const gap = worker && mode !== "strict";
const api = "/members/api/announcement/";
// Serve the pinned source build only at Ghost’s emitted URL. Keep all other off-site requests blocked.
const script = "https://cdn.jsdelivr.net/ghost/announcement-bar@~1.1/umd/announcement-bar.min.js";
const first = "<p>The ferry leaves at nine.</p>";
const second = "<p>The ferry leaves at ten.</p>";
const audience = '["free_members"]';
const keys = ["announcement_background", "announcement_content", "announcement_visibility"].sort();
type Setting = { key: string; value: string | null };

async function configuration(response: APIResponse) {
  expect(response.status()).toBe(200);
  const rows: Setting[] = (await response.json()).settings;
  return rows
    .filter(({ key }) => keys.includes(key))
    .map(({ key, value }) => ({ key, value }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

function notice(content: string) {
  return { announcement: [{ announcement: content, announcement_background: "light" }] };
}

function checkCache(response: APIResponse | Response) {
  const directives = response
    .headers()
    ["cache-control"].split(",")
    .map((part) => part.trim());
  expect(directives).toEqual(expect.arrayContaining(["private", "no-store"]));
  expect(directives).not.toContain("public");
}

async function checkApi(page: Page, content: string | null, label: string) {
  const response = await page.request.get(api, { maxRedirects: 0 });
  const observed = {
    status: response.status(),
    body: response.status() === 200 ? await response.json() : await response.text(),
  };
  if (mode === "changed-guest" && !content && label === "guest updated") {
    if (gap) observed.status = 200;
    else observed.body = notice(second);
  }
  expect
    .soft(observed, label + " announcement response")
    .toEqual(
      gap
        ? { status: 404, body: "" }
        : { status: 200, body: content ? notice(content) : { announcement: [{}] } },
    );
  if (response.status() === 200) checkCache(response);
}

async function capture(page: Page, label: string) {
  const folder = process.env.PARITY_ANNOUNCEMENT_CAPTURES;
  if (folder)
    await page.screenshot({
      path: folder + "/" + (worker ? "worker" : "ghost") + "-" + label + ".png",
      animations: "disabled",
    });
}

async function visit(page: Page, label: string, content: string | null, reload = false) {
  const endpoint = new URL(api, page.url()).href;
  const fetched: Response[] = [];
  const observed = (r: Response) => {
    if (r.url() === endpoint && r.request().method() === "GET") fetched.push(r);
  };
  page.on("response", observed);
  const navigation = reload ? await page.reload() : await page.goto("/");
  expect(page.url()).toBe(new URL("/", endpoint).href);
  expect(navigation?.status()).toBe(200);
  const tag = page.locator("script[data-announcement-bar]");
  const bar = page.locator(".gh-announcement-bar");
  if (gap) {
    await page.waitForLoadState("networkidle");
    expect(fetched.length, label + " no automatic fetch").toBe(0);
    expect(await tag.count(), label + " missing bootstrap").toBe(0);
    expect(await page.locator("#announcement-bar-root").count()).toBe(0);
    expect(await bar.count(), label + " no client").toBe(0);
  } else {
    expect(await tag.count(), label).toBe(1);
    expect(await tag.getAttribute("src")).toBe(script);
    expect(await tag.getAttribute("data-announcement-bar")).toBe(new URL("/", page.url()).href);
    expect(await tag.getAttribute("data-api-url")).toBe(endpoint);
    expect(await tag.getAttribute("data-preview")).toBeNull();
    await expect.poll(() => fetched.length).toBe(1);
    const [result] = fetched;
    assert(result);
    expect(result.status()).toBe(200);
    checkCache(result);
    expect(await result.json()).toEqual(content ? notice(content) : { announcement: [{}] });
    await page.locator("#announcement-bar-root").waitFor({ state: "attached" });
    if (content && label !== "free reload") {
      await bar.waitFor();
      expect(await bar.getAttribute("class")).toBe("gh-announcement-bar light");
      expect(await bar.isVisible()).toBe(true);
      expect(await bar.locator(".gh-announcement-bar-content").innerHTML()).toBe(content);
    } else {
      await page.waitForLoadState("networkidle");
      const visible = await bar.isVisible();
      expect(
        mode === "changed-dismissal" && label === "free reload" ? !visible : visible,
        label + " bar visibility",
      ).toBe(false);
      expect(await bar.count()).toBe(0);
    }
  }
  page.off("response", observed);
  await capture(page, label);
}

test("A free member dismisses an announcement until the Owner changes its content", async () => {
  await withMemberPublication(
    async ({ page, password, openViewer, mailUrl, origin }) => {
      await staffLogin(page, fixture.email, password);
      await singlePostFixture(page.request, origin);
      const guest = await openViewer();
      const free = await openViewer();
      await signInReader(free, page, mailUrl, readerEmail, readerName, 1);
      const uuid = await identity(free, true, readerEmail);
      assert(uuid);
      const owner = page.request;
      const read = async () => configuration(await owner.get(settings));
      const write = async (values: Setting[]) =>
        configuration(await owner.put(settings, { data: { settings: values } }));
      const original = await read();
      expect.soft(original, "initial announcement settings").toEqual(
        gap
          ? []
          : [
              { key: "announcement_background", value: "dark" },
              { key: "announcement_content", value: null },
              { key: "announcement_visibility", value: "[]" },
            ],
      );
      const save = async (content: string, initial: boolean) => {
        const changedContent = { key: "announcement_content", value: content };
        const values = [
          { key: "announcement_background", value: "light" },
          changedContent,
          { key: "announcement_visibility", value: audience },
        ].sort((a, b) => a.key.localeCompare(b.key));
        const saved = await write(initial ? values : [changedContent]);
        const fresh = await read();
        // There is no close control on the Worker. Perturb its observed omission instead.
        if (gap && initial && mode === "changed-dismissal") fresh.push(changedContent);
        expect.soft(saved, "Owner save " + content).toEqual(gap ? [] : values);
        expect.soft(fresh, "Owner independent read " + content).toEqual(gap ? [] : values);
      };
      if (!worker) {
        const path = process.env.PARITY_ANNOUNCEMENT_BUNDLE;
        assert(path, "Provide the prebuilt pinned announcement client");
        const body = readFileSync(path);
        expect(createHash("sha256").update(body).digest("hex")).toBe(
          "c06f817afd25812104fdab399622bc63be8b1c8e46be63416401288d6718d901",
        );
        for (const viewer of [guest, free])
          await viewer.route(script, (route) =>
            route.fulfill({
              body,
              contentType: "application/javascript",
              headers: { "access-control-allow-origin": "*" },
            }),
          );
      }
      await guest.goto("/");
      expect(guest.context() !== free.context()).toBe(true);
      try {
        await save(first, true);
        async function views(content: string, stage: string) {
          await identity(guest, false);
          expect((await identity(free, true, readerEmail)) === uuid).toBe(true);
          await checkApi(guest, null, "guest " + stage);
          await checkApi(free, content, "free " + stage);
          await visit(guest, "guest " + stage, null);
          await visit(free, "free " + stage, content);
        }
        await views(first, "initial");
        if (!gap) {
          const bar = free.locator(".gh-announcement-bar");
          await bar.getByRole("button", { name: "close", exact: true }).click();
          await bar.waitFor({ state: "detached" });
          expect(await bar.count(), "closed immediately").toBe(0);
          await capture(free, "closed");
          expect((await identity(free, true, readerEmail)) === uuid).toBe(true);
          await checkApi(free, first, "free reload");
          await visit(free, "free reload", first, true);
        }
        await save(second, false);
        await views(second, "updated");
      } finally {
        // An absent setting has no value to write back. Verify the original read in either case.
        if (original.length) expect(await write(original)).toEqual(original);
        expect(await read()).toEqual(original);
      }
    },
    { port: 28666 },
  );
});

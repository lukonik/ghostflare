import { chromium, type Page } from "playwright";
import { expect, test } from "vitest";
import { createDraft } from "../browser";
import { fixture } from "../fixture";
import { publication } from "../target";

async function checkPrivate(page: Page, origin: string, id: string) {
  const path = "/ghost/api/admin/posts/" + id + "/?formats=lexical,html";
  const read = async () => {
    const result = await page.request.get(path);
    expect(result.status()).toBe(200);
    const [post] = (await result.json()).posts;
    return post;
  };
  await expect.poll(async () => (await read()).html, { timeout: 15000 }).toBe(fixture.html);
  const draft = await read();
  expect(draft.status).toBe("draft");
  expect(draft.uuid).toMatch(/^[\da-f-]{36}$/);
  expect(JSON.parse(draft.lexical).root.children).toMatchObject([
    { type: "paragraph", children: [{ type: "extended-text", text: fixture.body }] },
  ]);
  await page.goto("/ghost/#/editor/post/" + id + "/");
  await page.reload();
  await page.getByTestId("editor-body").getByText(fixture.body, { exact: true }).waitFor();
  expect(await page.getByTestId("editor-title-input").inputValue()).toBe(fixture.title);
  await page.mouse.move(890, 33);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const preview = page.frameLocator('iframe[src*="/p/' + draft.uuid + '/"]').first();
  await preview.locator(".gh-content p").filter({ hasText: fixture.body }).first().waitFor();
  expect((await read()).lexical === draft.lexical).toBe(true);
  const secretPreview = await fetch(origin + "/p/" + draft.uuid + "/", { redirect: "manual" });
  expect(secretPreview.status).toBe(302);
  const location = new URL(secretPreview.headers.get("location")!, origin);
  expect(location.searchParams.get("member_status")).toBe("free");
  expect(location.origin === origin).toBe(true);
  expect((await (await fetch(location)).text()).includes(fixture.html)).toBe(true);
  const home = await (await fetch(origin)).text();
  const key = home.match(/data-key="([a-f0-9]+)"/)?.[1];
  expect(!!key).toBe(true);
  const paths = [
    ["/", 200],
    ["/" + draft.slug + "/", 404],
    ["/ghost/api/admin/posts/" + id + "/", 403],
    ["/ghost/api/content/posts/slug/" + draft.slug + "/?key=" + key, 404],
    ["/ghost/api/content/posts/?key=" + key, 200],
  ] as const;
  for (const [path, status] of paths) {
    const result = await fetch(origin + path, { redirect: "manual" });
    expect(result.status, path.split("?")[0]).toBe(status);
    const body = await result.text();
    for (const value of [fixture.title, fixture.body, draft.uuid])
      expect(body.includes(value)).toBe(false);
  }
  const invalid = await page.request.put(path, {
    data: { posts: [{ lexical: "{", updated_at: draft.updated_at }] },
  });
  expect(invalid.status()).toBe(422);
  expect((await invalid.json()).errors[0].type).toBe("ValidationError");
  const stale = await page.request.put(path, {
    data: {
      posts: [
        {
          title: "Old title",
          updated_at: new Date(Date.parse(draft.updated_at) - 90000).toISOString(),
        },
      ],
    },
  });
  expect(stale.status()).toBe(409);
  expect((await stale.json()).errors[0].code).toBe("UPDATE_COLLISION");
  expect((await read()).lexical === draft.lexical).toBe(true);
  expect((await read()).title).toBe(fixture.title);

  await page.keyboard.press("Escape");
  await page.goto("/ghost/#/posts/");
  await page.getByTestId("post-list-item-link").filter({ hasText: fixture.title }).first().click();
  await page.getByTestId("editor-body").getByText(fixture.body, { exact: true }).waitFor();
  const revised = fixture.title + " revisited";
  const input = page.getByTestId("editor-title-input");
  await input.fill(revised);
  await input.press("ControlOrMeta+s");
  await expect.poll(async () => (await read()).title, { timeout: 10000 }).toBe(revised);
  expect((await read()).slug).toBe(fixture.slug + "-revisited");
  expect(JSON.parse((await read()).lexical)).toStrictEqual(JSON.parse(draft.lexical));
  const wrongType = await page.request.put(path, {
    headers: { "Content-Type": "text/plain" },
    data: JSON.stringify({ posts: [{ title: "Wrong type" }] }),
  });
  expect(wrongType.status()).toBe(415);
  const editor = page.getByTestId("editor-body").getByRole("textbox").first();
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Back before autosave.");
  await page.goBack();
  await expect
    .poll(async () => (await read()).html, { timeout: 10000 })
    .toContain("Back before autosave.");
  await page.getByTestId("post-list-item-link").filter({ hasText: revised }).first().click();
  await page
    .getByTestId("editor-body")
    .getByText(/Back before autosave/)
    .waitFor();
}

async function checkExpiredEditor(page: Page, id: string) {
  const input = page.getByTestId("editor-title-input");
  const unsaved = fixture.title + " still editing";
  await input.fill(unsaved);
  // Sign out independently of this tab, then simulate returning to it.
  expect((await page.request.delete("/ghost/api/admin/session/")).status()).toBe(204);
  const path = "/ghost/api/admin/posts/" + id + "/";
  expect((await page.request.get(path)).status()).toBe(403);
  let checks = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/ghost/api/admin/authentication/setup/") checks++;
  });
  await page.evaluate(() => {
    window.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("offline"));
    window.dispatchEvent(new Event("online"));
  });
  const [denied] = await Promise.all([
    page.waitForResponse(
      (r) => new URL(r.url()).pathname === path && r.request().method() === "PUT",
    ),
    page.keyboard.press("ControlOrMeta+s"),
  ]);
  expect(denied.status()).toBe(403);
  expect(checks).toBe(0);
  await page.getByTestId("editor-save-error").filter({ hasText: "Authorization failed" }).waitFor();
  expect(await input.inputValue()).toBe(unsaved);
}

test("Reopen a Koenig draft, preview by UUID and withhold it from public reads", async () => {
  const target =
    process.env.PARITY_WORKER === "1"
      ? await (await import("../worker-target")).workerPublication()
      : publication(undefined, 2375);
  try {
    if ("start" in target) target.start?.();
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const page = await browser.newPage({
        baseURL: target.origin,
        viewport: { width: 1280, height: 800 },
        serviceWorkers: "block",
      });
      page.setDefaultTimeout(12000);
      await page
        .context()
        .route("**/*", (route) =>
          new URL(route.request().url()).origin === target.origin
            ? route.continue()
            : route.abort(),
        );
      const id = await createDraft(page, target.origin);
      await checkPrivate(page, target.origin, id);
      if (process.env.PARITY_WORKER === "1") await checkExpiredEditor(page, id);
    } finally {
      await browser.close();
    }
  } finally {
    await target.stop?.();
  }
});

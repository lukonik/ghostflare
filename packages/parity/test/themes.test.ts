import { randomUUID } from "node:crypto";
import { strToU8, zipSync } from "fflate";
import { chromium, type Browser } from "playwright";
import { expect, test } from "vitest";
import { fixture } from "../fixture";
import { publication } from "../target";

const worker = process.env.PARITY_WORKER === "1";
const admin = "/ghost/api/admin/";
const themes = admin + "themes/";

function archive(name: string, label: string, valid = true, extra: Record<string, string> = {}) {
  const pkg = {
    name,
    version: "1.0.0",
    author: { email: fixture.email },
    keywords: ["ghost-theme"],
    config: { posts_per_page: 5, card_assets: true },
  };
  const title = worker ? "{{ site.title }}" : "{{@site.title}}";
  const heading = `<h1>${label} · ${title}</h1>`;
  const template = worker
    ? `<!doctype html><html><body>${heading}</body></html>`
    : `<!doctype html><html><head>{{ghost_head}}</head><body>${heading}{{ghost_foot}}</body></html>`;
  const extension = worker ? "liquid" : "hbs";
  const files: Record<string, string> = {
    "package.json": JSON.stringify(pkg),
    ["index." + extension]: template,
  };
  if (valid) files["post." + extension] = template;
  // Ghost's scanner also checks Koenig styles on otherwise minimal Handlebars themes.
  if (!worker) files["assets/cards.css"] = ".kg-width-wide{width:100%}.kg-width-full{width:100vw}";
  const contents = Object.entries({ ...files, ...extra }).map(([path, value]) => [
    path,
    strToU8(value),
  ]);
  return {
    name: name + ".zip",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync(Object.fromEntries(contents))),
  };
}

test("Owners upload, switch and replace themes while anonymous readers see only the active version", async () => {
  let target: { origin: string; stop?: () => void | Promise<void> } | undefined;
  let browser: Browser | undefined;
  try {
    if (worker) {
      const { workerPublication } = await import("../worker-target");
      target = await workerPublication();
    } else {
      const ghost = publication(undefined, 2374);
      target = ghost;
      ghost.start?.();
    }
    const { origin } = target;
    browser = await chromium.launch({ channel: "chrome" });
    const staff = await browser.newPage({
      baseURL: origin,
      viewport: { width: 1280, height: 800 },
      extraHTTPHeaders: { Origin: origin },
      serviceWorkers: "block",
    });
    await staff.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      // Aborting this stylesheet prevents Ghost's lazy settings module from loading.
      if (url.origin === "https://fonts.bunny.net" && url.pathname === "/css")
        return route.fulfill({ contentType: "text/css", body: "" });
      return route.abort();
    });
    const api = staff.request;
    const password = randomUUID();
    const { name, email, site } = fixture;
    const upload = async (file: ReturnType<typeof archive>) => {
      try {
        return await api.post(themes + "upload/", { multipart: { file } });
      } catch {
        // Playwright includes the session cookie in its network error trace.
        throw new Error("Could not complete the theme upload.");
      }
    };
    expect((await upload(archive("bay", "Hidden"))).status()).toBe(403);
    expect(
      (
        await api.post(admin + "authentication/setup/", {
          data: { setup: [{ name, email, password, blogTitle: site }] },
        })
      ).status(),
    ).toBe(201);
    expect(
      (await api.post(admin + "session/", { data: { username: email, password } })).status(),
    ).toBe(201);
    const reader = await browser.newPage({
      baseURL: origin,
      viewport: { width: 1280, height: 800 },
      serviceWorkers: "block",
    });
    await reader.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
    );
    const read = async (label: string) => {
      const response = await reader.goto("/", { waitUntil: "domcontentloaded" });
      if (!response) throw new Error("Missing anonymous homepage response");
      expect(response.url()).toBe(origin + "/");
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toContain("text/html");
      if (worker) {
        expect(response.headers()["cache-control"]).toContain("no-store");
        expect(response.headers()["content-security-policy"]).toContain("sandbox");
      }
      const html = await response.text();
      expect(html.includes(`<h1>${label} · ${site}</h1>`), "Anonymous home renders " + label).toBe(
        true,
      );
      const heading = reader.getByRole("heading", { level: 1 });
      expect(await heading.isVisible()).toBe(true);
      expect(await heading.innerText()).toBe(label + " · " + site);
    };
    await staff.goto("/ghost/#/settings/design/change-theme");
    await staff.getByRole("button", { name: "Upload theme" }).click();
    const [uploaded] = await Promise.all([
      staff.waitForResponse((r) => new URL(r.url()).pathname === themes + "upload/"),
      staff.locator("#theme-upload").setInputFiles(archive("bay", "Sunrise")),
    ]);
    expect(uploaded.status()).toBe(200);
    expect(uploaded.headers()["x-cache-invalidate"]).toBeUndefined();
    expect((await uploaded.json()).themes).toMatchObject([
      { name: "bay", active: false, package: { version: "1.0.0" } },
    ]);
    const [activated] = await Promise.all([
      staff.waitForResponse((r) => new URL(r.url()).pathname === themes + "bay/activate/"),
      staff.getByRole("button", { name: "Activate theme", exact: true }).click(),
    ]);
    expect(activated.status()).toBe(200);
    expect(activated.headers()["x-cache-invalidate"]).toBe("/*");
    expect((await activated.json()).themes).toMatchObject([{ name: "bay", active: true }]);
    await read(import.meta.env.MODE === "changed" ? "Sunset" : "Sunrise");

    const next = await upload(archive("port", "Noon"));
    expect(next.status()).toBe(200);
    expect((await next.json()).themes).toMatchObject([{ name: "port", active: false }]);
    await read("Sunrise");
    const activate = (name: string) => api.put(themes + name + "/activate/");
    const live = await activate("port");
    expect(live.status()).toBe(200);
    expect(live.headers()["x-cache-invalidate"]).toBe("/*");
    expect((await live.json()).themes).toMatchObject([{ name: "port", active: true }]);
    await read("Noon");
    // Reopen after the API changes so the overwrite prompt sees the fresh list.
    await staff.goto("about:blank");
    await staff.goto("/ghost/#/settings/design/change-theme");
    await staff.getByRole("button", { name: "Upload theme" }).click();
    await staff.locator("#theme-upload").setInputFiles(archive("port", "Broken", false));
    const [invalid] = await Promise.all([
      staff.waitForResponse((r) => new URL(r.url()).pathname === themes + "upload/"),
      staff.getByRole("button", { name: "Overwrite", exact: true }).click(),
    ]);
    expect(invalid.status()).toBe(422);
    await staff.getByText("Theme not uploaded", { exact: true }).waitFor();
    expect((await invalid.json()).errors[0]).toMatchObject({
      type: "ThemeValidationError",
      message: 'Theme "port" is not compatible or contains errors.',
    });
    expect((await activate("absent")).status()).toBe(422);
    expect((await upload(archive("source", "Reserved"))).status()).toBe(422);
    if (worker) {
      const file = archive("port", "Broken");
      expect((await upload({ ...file, buffer: Buffer.from("Not an archive") })).status()).toBe(422);
      expect((await upload({ ...file, buffer: Buffer.alloc(512 * 1024) })).status()).toBe(413);
      const badFiles: Record<string, string>[] = [
        { "index.liquid": "{% include 'secret' %}" },
        { "index.liquid": "{{ site.title | nosuchfilter }}" },
        { "index.liquid": "{{ site.title | raw }}" },
        { "page.liquid": "{{ request.headers }}" },
        { "post.liquid": "{{ broken" },
        { "../index.liquid": "unsafe" },
        { "index.hbs": "{{@site.title}}" },
        { "package.json": "{}" },
        { "index.liquid": "x".repeat(512 * 1024) },
      ];
      for (const extra of badFiles) {
        expect((await upload(archive("port", "Broken", true, extra))).status()).toBe(422);
      }
    }
    await read("Noon");
    const overwrite = await upload(archive("port", "Sunset"));
    expect(overwrite.status()).toBe(200);
    expect(overwrite.headers()["x-cache-invalidate"]).toBe("/*");
    expect((await overwrite.json()).themes).toMatchObject([{ name: "port", active: true }]);
    await read("Sunset");
    expect((await activate("bay")).status()).toBe(200);
    const all = await (await api.get(themes)).json();
    expect(all.themes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "bay", active: true }),
        expect.objectContaining({ name: "port", active: false }),
      ]),
    );
    const active = await (await api.get(themes + "active/")).json();
    expect(active.themes).toMatchObject([{ name: "bay", active: true }]);
    await read("Sunrise");
  } finally {
    await browser?.close();
    await target?.stop?.();
  }
});

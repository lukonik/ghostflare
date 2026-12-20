import { randomUUID } from "node:crypto";
import { chromium, type Browser } from "playwright";
import { expect, test } from "vitest";
import { fixture } from "../fixture";
import { publication } from "../target";
import { archive, readUploadedTheme, themeApi, themes } from "../theme-helpers";

const worker = process.env.PARITY_WORKER === "1";
const admin = "/ghost/api/admin/";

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
    const { upload, activate } = themeApi(staff);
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
    const read = (label: string) => readUploadedTheme(reader, origin + "/", label + " · " + site);
    const source = { name: "source", active: true, package: { version: "1.7.7" } };
    expect((await (await api.get(themes + "active/")).json()).themes).toMatchObject([source]);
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
    await activate("port");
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
    expect((await api.put(themes + "absent/activate/")).status()).toBe(422);
    expect((await upload(archive("source", "Reserved"))).status()).toBe(422);
    if (worker) {
      const file = archive("port", "Broken");
      expect((await upload({ ...file, buffer: Buffer.from("Not an archive") })).status()).toBe(422);
      expect((await upload({ ...file, buffer: Buffer.alloc(512 * 1024) })).status()).toBe(413);
      const repeatedCard =
        "{% get posts, limit: 12 %}{% for item in posts %}{% render 'card', post: item %}{% endfor %}";
      const badFiles: Record<string, string>[] = [
        { "post.liquid": repeatedCard, "partials/card.liquid": "{{ post.title }}".repeat(400) },
        { "post.liquid": repeatedCard, "partials/card.liquid": "x".repeat(96 * 1024) },
        { "index.liquid": "{% include 'secret' %}" },
        { "index.liquid": "{{ site.title | nosuchfilter }}" },
        { "index.liquid": "{{ site.title | raw }}" },
        { "page.liquid": "{{ request.headers }}" },
        { "post.liquid": "{% layout 'absent' %}Article" },
        { "post.liquid": "{% render 'missing', post: post %}" },
        { "post.liquid": "{% layout post.slug %}Article" },
        { "post.liquid": "{% render '../card' %}" },
        { "layouts/shell.liquid": "{% layout 'shell' %}{% block %}{% endblock %}" },
        { "layouts/shell.liquid": "No slot for content" },
        { "partials/card.liquid": "{% render 'card' %}" },
        { "partials/unused.liquid": "{{ post.html | raw }}" },
        { "partials/extra.liquid": "{{ post.uuid }}" },
        { "partials/../card.liquid": "Hidden" },
        {
          "partials/title.liquid": "Heading",
          "layouts/title.liquid": "{% block %}{% endblock %}",
        },
        { "post.liquid": "{% get posts, limit: 13 %}" },
        { "post.liquid": "{% get posts, limit: 1 %}{% get posts, limit: 2 %}" },
        { "post.liquid": "{% get posts, tag: post.title, limit: 4 %}" },
        { "post.liquid": "{% get posts, status: 'draft', limit: 1 %}" },
        {
          "post.liquid":
            "{% get posts, limit: 4 %}{% for item in posts %}{{ item.lexical }}{% endfor %}",
        },
        {
          "post.liquid":
            "{% get posts, limit: 4 %}{% for item in posts %}{% for item in posts %}{{ item.title }}{% endfor %}{% endfor %}",
        },
        { "post.liquid": "{{ broken" },
        { "../index.liquid": "unsafe" },
        { "index.hbs": "{{@site.title}}" },
        { "package.json": "{}" },
        { "index.liquid": "x".repeat(512 * 1024) },
      ];
      for (const extra of badFiles) {
        expect(
          (await upload(archive("port", "Broken", true, extra))).status(),
          JSON.stringify(extra).slice(0, 120),
        ).toBe(422);
      }
    }
    await read("Noon");
    const overwrite = await upload(archive("port", "Sunset"));
    expect(overwrite.status()).toBe(200);
    expect(overwrite.headers()["x-cache-invalidate"]).toBe("/*");
    expect((await overwrite.json()).themes).toMatchObject([{ name: "port", active: true }]);
    await read("Sunset");
    await activate("bay");
    const all = await (await api.get(themes)).json();
    expect(all.themes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "source", active: false }),
        expect.objectContaining({ name: "bay", active: true }),
        expect.objectContaining({ name: "port", active: false }),
      ]),
    );
    const active = await (await api.get(themes + "active/")).json();
    expect(active.themes).toMatchObject([{ name: "bay", active: true }]);
    await read("Sunrise");
    expect((await reader.request.put(themes + "source/activate/")).status()).toBe(403);
    await read("Sunrise");
    expect(await activate("source")).toMatchObject(source);
    expect((await (await api.get(themes + "active/")).json()).themes).toMatchObject([source]);
    expect((await reader.goto("/"))?.status()).toBe(200);
    expect(await reader.title()).toBe(site);
    expect(await reader.locator(".gh-header-title").innerText()).toBe(
      "Thoughts, stories and ideas.",
    );
  } finally {
    await browser?.close();
    await target?.stop?.();
  }
});

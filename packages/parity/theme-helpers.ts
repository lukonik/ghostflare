import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import type { Page } from "playwright";
import { expect } from "vitest";
import { fixture } from "./fixture";

const worker = process.env.PARITY_WORKER === "1";
export const themes = "/ghost/api/admin/themes/";

export function archive(
  name: string,
  label: string,
  valid = true,
  extra: Record<string, string> = {},
) {
  const pkg = {
    name,
    version: "1.0.0",
    author: { email: fixture.email },
    keywords: ["ghost-theme"],
    config: { posts_per_page: 5, card_assets: true },
  };
  function template(title: string) {
    const heading = `<h1>${label} · ${title}</h1>`;
    return worker
      ? `<!doctype html><html><body>${heading}</body></html>`
      : `<!doctype html><html><head>{{ghost_head}}</head><body>${heading}{{ghost_foot}}</body></html>`;
  }
  const extension = worker ? "liquid" : "hbs";
  const files: Record<string, string> = {
    "package.json": JSON.stringify(pkg),
    ["index." + extension]: template(worker ? "{{ site.title }}" : "{{@site.title}}"),
  };
  if (valid)
    files["post." + extension] = template(
      worker ? "{{ post.title }}" : "{{#post}}{{title}}{{/post}}",
    );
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

export function themeApi(staff: Page) {
  async function upload(file: ReturnType<typeof archive>) {
    try {
      return await staff.request.post(themes + "upload/", { multipart: { file } });
    } catch {
      // Playwright includes the session cookie in its network error trace.
      throw new Error("Could not complete the theme upload.");
    }
  }

  async function activate(name: string) {
    const response = await staff.request.put(themes + name + "/activate/");
    expect(response.status()).toBe(200);
    expect(response.headers()["x-cache-invalidate"]).toBe("/*");
    const result = await response.json();
    expect(result.themes).toMatchObject([{ name, active: true }]);
    return result.themes[0];
  }

  return { upload, activate };
}

export async function readUploadedTheme(reader: Page, url: string, expected: string) {
  const response = await reader.goto(url, { waitUntil: "domcontentloaded" });
  if (!response) throw new Error("Missing anonymous theme response");
  expect(response.url()).toBe(url);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("text/html");
  if (worker) {
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(response.headers()["content-security-policy"]).toContain("sandbox");
  }
  const html = await response.text();
  expect(html.includes(`<h1>${expected}</h1>`), "Anonymous page renders " + expected).toBe(true);
  const heading = reader.getByRole("heading", { level: 1 });
  expect(await heading.isVisible()).toBe(true);
  expect(await heading.innerText()).toBe(expected);
}

export async function roundTripTheme(staff: Page, reader: Page, path: string, title: string) {
  const { upload, activate } = themeApi(staff);
  const response = await upload(archive("bay", "Sunrise"));
  expect(response.status()).toBe(200);
  expect((await response.json()).themes).toMatchObject([{ name: "bay", active: false }]);
  await activate("bay");
  const url = new URL(path, staff.url()).href;
  await readUploadedTheme(reader, url, "Sunrise · " + title);
  await activate("source");
  const restored = await reader.goto(url, { waitUntil: "domcontentloaded" });
  expect(restored?.status()).toBe(200);
  expect(restored?.url()).toBe(url);
  const heading = reader.locator("h1.gh-article-title");
  expect(await heading.isVisible()).toBe(true);
  expect(await heading.innerText()).toBe(title);
}

export async function activateSourceUpload(staff: Page, reader: Page, path: string) {
  const name = "ferry-source";
  const files: Record<string, Uint8Array> = {
    "package.json": strToU8(JSON.stringify({ name, version: "1.7.7" })),
  };
  for (const file of [
    "default.liquid",
    "index.liquid",
    "post.liquid",
    "page.liquid",
    "signup.liquid",
  ]) {
    files[file] = readFileSync(new URL("../../apps/worker/src/source/" + file, import.meta.url));
  }
  const zip = (contents: typeof files) => ({
    name: name + ".zip",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync(contents)),
  });
  // Source is already warm. Uploading alone must leave the previous HTML live.
  await staff.goto("/ghost/#/settings/design/change-theme");
  await staff.getByRole("button", { name: "Upload theme" }).click();
  const [upload] = await Promise.all([
    staff.waitForResponse((r) => new URL(r.url()).pathname === themes + "upload/"),
    staff.locator("#theme-upload").setInputFiles(zip(files)),
  ]);
  expect(upload.status(), "Upload the Liquid Source port").toBe(200);
  expect((await upload.json()).themes).toMatchObject([{ name, active: false }]);
  const before = await reader.goto(path);
  expect(before?.headers()["x-ghostflare-cache"]).toBe("HIT");
  expect(await reader.locator("html").getAttribute("data-theme")).toBeNull();
  const [activation] = await Promise.all([
    staff.waitForResponse((r) => new URL(r.url()).pathname === themes + name + "/activate/"),
    staff.getByRole("button", { name: "Activate theme", exact: true }).click(),
  ]);
  expect(activation.status()).toBe(200);
  expect((await activation.json()).themes).toMatchObject([{ name, active: true }]);
  const activated = await reader.goto(path);
  expect(activated?.headers()["x-ghostflare-cache"]).toBe("MISS");
  expect(await reader.locator("html").getAttribute("data-theme")).toBe(name);

  // Being installed with this name never grants permission to run custom raw output.
  const { upload: replace } = themeApi(staff);
  for (const file of Object.keys(files).filter((key) => key.endsWith(".liquid"))) {
    const modified = zip({ ...files, [file]: strToU8("{{ post.html | raw }}") });
    expect((await replace(modified)).status(), file).toBe(422);
  }
  const incomplete = { ...files };
  delete incomplete["page.liquid"];
  expect((await replace(zip(incomplete))).status()).toBe(422);
}

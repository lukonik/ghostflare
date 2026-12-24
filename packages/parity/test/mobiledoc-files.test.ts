import { randomUUID } from "node:crypto";
import { chromium, request, type APIResponse, type Page } from "playwright";
import { expect, test } from "vitest";
import {
  adminClientCall,
  adminIntegration,
  checkedAdminJson,
  type AdminPost,
} from "../admin-client-helpers";
import { fixture } from "../fixture";
import { file, fileCaption, fileTitle } from "../media-fixture";
import { admin, worker } from "../member-helpers";
import { disposableGhost } from "../target";

const changed = import.meta.env.MODE === "changed";
const formats = "mobiledoc,lexical,html,plaintext";

function body(version: string, ...files: object[]) {
  return JSON.stringify({
    version,
    atoms: [],
    markups: [],
    cards: files.map((payload) => ["file", payload]),
    sections: files.map((_, index) => [10, index]),
  });
}

// Check the actual attributes and text, including the SVG's accessible name.
// Browsers resolve anchor.href even when the server leaked a relative path.
async function web(
  view: Page,
  html: string,
  src: string,
  title: string,
  caption: string,
  size: string,
) {
  await view.setContent(html);
  const cards = view.locator(".kg-card.kg-file-card");
  expect
    .soft(
      await cards.evaluateAll((nodes) =>
        nodes.map((card) => {
          const link = card.querySelector("a.kg-file-card-container");
          const field = (name: string) => card.querySelector(".kg-file-card-" + name)?.textContent;
          return [
            link?.getAttribute("href"),
            link?.getAttribute("title"),
            link?.getAttribute("download"),
            field("title"),
            field("caption"),
            field("filename"),
            field("filesize"),
            card.querySelector(".kg-file-card-icon svg title")?.textContent,
          ];
        }),
      ),
    )
    .toEqual([[src, "Download", "", title, caption, file.name, size, "download-circle"]]);
}

test("converted file cards download the upload on the web and link to the post in email", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2769);
  const { origin } = site;
  const staff = await request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  const reader = await request.newContext({ baseURL: origin });
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    if ("start" in site) site.start();
    const password = randomUUID();
    const { email, name, site: blogTitle } = fixture;
    await checkedAdminJson("Owner setup", 201, () =>
      staff.post(admin + "authentication/setup/", {
        data: { setup: [{ blogTitle, name, email, password }] },
      }),
    );
    const client = await adminIntegration({ request: staff }, origin, password, "File desk");
    const view = await browser.newPage({ javaScriptEnabled: false });
    await view.route("**/*", (route) => route.abort());
    const { files } = await checkedAdminJson<{ files: { url: string }[] }>("Upload file", 201, () =>
      staff.post(admin + "files/upload/", { multipart: { file } }),
    );
    const upload = new URL(files[0].url, origin);
    expect(upload.origin).toBe(origin);
    const src = upload.href;
    const basic = { version: 1, src, fileName: file.name, fileSize: file.buffer.length };
    const complete = { ...basic, fileTitle, fileCaption };
    const hidden = { ...basic, src: "  ", fileTitle: "No download" };
    const initial = body("0.3.1", complete);
    const replacement = body("0.3.2", hidden, { ...basic, src: upload.pathname });
    const words = file.name + "24 Bytesdownload-circle";

    async function newsletter(post: AdminPost, labels: boolean) {
      const { email_previews } = await checkedAdminJson<{
        email_previews: { html: string; plaintext: string }[];
      }>("Free file preview", 200, () =>
        staff.get(admin + "email_previews/posts/" + post.id + "/?member_status=free"),
      );
      const { html, plaintext } = email_previews[0];
      const destination =
        origin + (post.status === "published" ? "/" + post.slug + "/" : "/p/" + post.uuid + "/");
      await view.setContent(html);
      const links = await view
        .locator("table.kg-file-card a")
        .evaluateAll((nodes) =>
          nodes.map((a) => [
            a.className,
            a.getAttribute("href"),
            a.getAttribute("target"),
            a.textContent?.trim(),
          ]),
        );
      if (changed && post.status === "published" && links.length) links[0][1] = src;
      const fields = [
        ...(labels
          ? [
              ["kg-file-title", fileTitle],
              ["kg-file-description", fileCaption],
            ]
          : []),
        ["kg-file-meta", file.name + " • 24 Bytes"],
        ["", ""],
      ];
      expect
        .soft(links, "Free newsletter file links")
        .toEqual(fields.map(([label, text]) => [label, destination, "_blank", text]));
      expect
        .soft(
          await view.locator("table.kg-file-card").evaluateAll((nodes) =>
            nodes.map((table) => {
              const icon = table.querySelector(".kg-file-thumbnail img");
              return [
                table.getAttribute("width"),
                table.getAttribute("cellpadding"),
                getComputedStyle(table).borderRadius,
                table.querySelector(".kg-file-name")?.textContent,
                icon && getComputedStyle(icon).width,
                icon && getComputedStyle(icon.parentElement!.parentElement!).backgroundColor,
              ];
            }),
          ),
        )
        .toEqual([["100%", "4", "3px", file.name, labels ? "24px" : "20px", "rgb(255, 26, 117)"]]);
      expect
        .soft(html.includes(src) || plaintext.includes(src) || html.includes(hidden.fileTitle))
        .toBe(false);
      const text =
        (labels
          ? fileTitle +
            " [" +
            destination +
            "]" +
            "\n".repeat(7) +
            fileCaption +
            " [" +
            destination +
            "]" +
            "\n".repeat(6)
          : "") +
        file.name +
        " • 24 Bytes [" +
        destination +
        "]" +
        "\n".repeat(8) +
        destination;
      expect
        .soft(await view.locator(".preheader").textContent())
        .toBe("\n".repeat(labels ? 12 : 13) + text + "\n".repeat(6));
      expect.soft(plaintext.includes(text), "File newsletter plaintext").toBe(true);
    }

    for (const resource of ["posts", "pages"] as const) {
      const collection = admin + resource + "/";
      async function one(label: string, status: number, action: () => Promise<APIResponse>) {
        const result = await checkedAdminJson<Record<typeof resource, AdminPost[]>>(
          resource + " " + label,
          status,
          action,
        );
        return result[resource][0];
      }
      const draft = await one("create", 201, () =>
        staff.post(collection, {
          params: { formats },
          data: { [resource]: [{ title: "First timetable " + resource, mobiledoc: initial }] },
        }),
      );
      const path = collection + draft.id + "/?formats=" + formats;
      const read = () => one("reopen", 200, () => staff.get(path));
      const put = (post: AdminPost, input: object) =>
        staff.put(path, { data: { [resource]: [{ updated_at: post.updated_at, ...input }] } });
      const title = "Late ferry " + resource;
      const renamed = await one("rename", 200, () => put(draft, { title }));
      expect(renamed.title).toBe(title);
      for (const post of [draft, renamed, await read()]) {
        expect(post).toMatchObject({
          status: "draft",
          mobiledoc: null,
          lexical: draft.lexical,
          html: draft.html,
          plaintext: fileTitle + fileCaption + words,
          excerpt: fileTitle + fileCaption + words,
        });
        expect(JSON.parse(post.lexical ?? "").root.children).toEqual([
          { type: "file", ...complete },
        ]);
      }
      await web(view, renamed.html ?? "", src, fileTitle, fileCaption, "24 Bytes");
      if (resource === "posts") await newsletter(renamed, true);
      const edit = await adminClientCall("Replace " + resource + " file", () =>
        client[resource].edit(
          {
            id: draft.id,
            updated_at: renamed.updated_at,
            mobiledoc: replacement,
          },
          { formats },
        ),
      );
      const saved = await read();
      const winner = {
        title,
        status: "draft",
        updated_at: edit.updated_at,
        lexical: edit.lexical,
        html: edit.html,
        mobiledoc: null,
        plaintext: words,
        excerpt: words,
      };
      for (const post of [edit, saved]) {
        expect(post).toMatchObject(winner);
        expect(JSON.parse(post.lexical ?? "").root.children).toEqual([
          { type: "file", ...hidden },
          { type: "file", ...basic },
        ]);
      }
      const savedUrl = JSON.parse(saved.lexical ?? "").root.children[1].src;
      expect.soft(changed ? upload.pathname : savedUrl, resource + " saved file URL").toBe(src);
      await web(view, saved.html ?? "", src, "", "", "24 Bytes");
      const conflict = await checkedAdminJson<{ errors: object[] }>("Stale file", 409, () =>
        put(saved, { mobiledoc: initial, updated_at: "2018-01-01T00:00:00.000Z" }),
      );
      expect(conflict.errors).toMatchObject([
        {
          type: "UpdateCollisionError",
          details: { changedFields: ["lexical"], serverUpdatedAt: saved.updated_at },
        },
      ]);
      expect(await read()).toMatchObject(winner);
      const invalid = await checkedAdminJson<{ errors: object[] }>("Absent file", 422, () =>
        put(saved, {
          mobiledoc: JSON.stringify({ ...JSON.parse(replacement), sections: [[10, 99]] }),
        }),
      );
      expect(invalid.errors).toMatchObject([
        { type: "ValidationError", context: "Invalid mobiledoc structure." },
      ]);
      expect(await read()).toMatchObject(winner);
      const preview = await reader.get("/p/" + saved.uuid + "/?member_status=free");
      expect(preview.status()).toBe(200);
      await web(view, await preview.text(), src, "", "", "24 Bytes");
      if (resource === "posts") await newsletter(saved, false);
      async function publicRead(post: AdminPost, live: boolean) {
        const api = await reader.get(
          "/ghost/api/content/" + resource + "/slug/" + post.slug + "/",
          { params: { key: client.contentKey, formats: "html,plaintext" } },
        );
        const page = await reader.get("/" + post.slug + "/");
        for (const response of [api, page]) {
          expect(response.status()).toBe(live ? 200 : 404);
          if (!live) expect((await response.text()).includes(file.name)).toBe(false);
        }
        if (!live) return;
        const row = (await api.json())[resource][0];
        expect(row).toMatchObject({ id: post.id, html: saved.html, plaintext: words });
        expect(row).not.toHaveProperty("lexical");
        expect(row).not.toHaveProperty("mobiledoc");
        await web(view, await page.text(), src, "", "", "24 Bytes");
        const download = await reader.get(src);
        expect(download.status()).toBe(200);
        expect(await download.body()).toEqual(file.buffer);
      }
      await publicRead(saved, false);
      const published = await one("publish", 200, () => put(saved, { status: "published" }));
      expect(published).toMatchObject({
        title,
        status: "published",
        html: saved.html,
        lexical: saved.lexical,
      });
      await publicRead(published, true);
      if (resource === "posts") await newsletter(published, false);
    }
    const omitted = { type: "file", src: null };
    const relative = {
      type: "file",
      ...basic,
      src: upload.pathname.replace("/files/", "/files//"),
      fileSize: null,
      fileTitle: null,
      fileCaption: null,
    };
    const lexical = JSON.stringify({
      root: { type: "root", version: 1, children: [omitted, relative] },
    });
    const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>(
      "Direct Lexical file",
      201,
      () =>
        staff.post(admin + "posts/", {
          params: { formats },
          data: { posts: [{ title: "Direct file", lexical }] },
        }),
    );
    expect(JSON.parse(posts[0].lexical ?? "").root.children).toEqual([
      omitted,
      { ...relative, src },
    ]);
    await web(view, posts[0].html ?? "", src, "", "", "0 Byte");
  } finally {
    await browser.close();
    await reader.dispose();
    await staff.dispose();
    await site.stop();
  }
});

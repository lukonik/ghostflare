import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { chromium, request, type APIResponse, type Page } from "playwright";
import { expect, test } from "vitest";
import {
  adminClientCall,
  adminIntegration,
  checkedAdminJson,
  type AdminPost,
} from "../admin-client-helpers";
import { fixture } from "../fixture";
import { audio } from "../media-fixture";
import { admin, worker } from "../member-helpers";
import { disposableGhost } from "../target";

const changed = import.meta.env.MODE === "changed";
const formats = "mobiledoc,lexical,html,plaintext";
const artwork = {
  name: "Ferry.png",
  mimeType: "image/png",
  buffer: readFileSync(new URL("../ferry.png", import.meta.url)),
};

function body(version: string, ...cards: object[]) {
  return JSON.stringify({
    version,
    atoms: [],
    markups: [],
    cards: cards.map((payload) => ["audio", payload]),
    sections: cards.map((_, index) => [10, index]),
  });
}

async function web(
  view: Page,
  html: string,
  src: string,
  title: string,
  duration: string,
  thumbnail = "",
) {
  await view.setContent(html);
  const players = await view.locator(".kg-card.kg-audio-card").evaluateAll((cards) =>
    cards.map((card) => {
      const player = card.querySelector("audio");
      const image = card.querySelector("img.kg-audio-thumbnail");
      return [
        player?.getAttribute("src"),
        player?.getAttribute("preload"),
        card.querySelector(".kg-audio-title")?.textContent,
        card.querySelector(".kg-audio-duration")?.textContent,
        image?.getAttribute("src"),
        image?.classList.contains("kg-audio-hide"),
        card.querySelector(".placeholder")?.classList.contains("kg-audio-hide"),
        card.querySelector("button.kg-audio-play-icon")?.getAttribute("aria-label"),
      ];
    }),
  );
  expect
    .soft(players)
    .toEqual([
      [src, "metadata", title, duration, thumbnail, !thumbnail, !!thumbnail, "Play audio"],
    ]);
}

test("legacy audio survives post and page edits and links to the article in free email", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2773);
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
    const client = await adminIntegration({ request: staff }, origin, password, "Ferry recordings");
    const view = await browser.newPage({ javaScriptEnabled: false });
    await view.route("**/*", (route) => route.abort());
    const { media } = await checkedAdminJson<{ media: { url: string; thumbnail_url: string }[] }>(
      "Upload recording",
      201,
      () => staff.post(admin + "media/upload/", { multipart: { file: audio, thumbnail: artwork } }),
    );
    const { url: src, thumbnail_url: cover } = media[0];
    const path = new URL(src).pathname;
    expect(new URL(src).origin).toBe(origin);
    expect(new URL(cover).origin).toBe(origin);
    const original = {
      version: 1,
      src,
      title: "Ferry & bells",
      duration: 63.9,
      mimeType: audio.mimeType,
      thumbnailSrc: cover,
    };
    const revised = { version: 1, src, title: "Fog signal", duration: 3 };
    const hidden = { version: 1, src: "  ", title: "Ignored clip", thumbnailSrc: cover };
    const initial = body("0.3.1", original);
    const replacement = body("0.3.2", hidden, { ...revised, src: path });

    async function newsletter(post: AdminPost, title: string, time: string, thumbnail?: string) {
      const { email_previews } = await checkedAdminJson<{
        email_previews: { html: string; plaintext: string }[];
      }>("Free audio preview", 200, () =>
        staff.get(admin + "email_previews/posts/" + post.id + "/?member_status=free"),
      );
      const { html, plaintext } = email_previews[0];
      const destination =
        origin + (post.status === "published" ? "/" + post.slug + "/" : "/p/" + post.uuid + "/");
      await view.setContent(html);
      const card = view.locator("table.kg-audio-card");
      const links = await card
        .locator("a")
        .evaluateAll((nodes) =>
          nodes.map((a) => [
            a.className,
            a.getAttribute("href"),
            a.getAttribute("target"),
            a.textContent?.trim(),
          ]),
        );
      if (changed && post.status === "published" && links.length) links[0][1] = src;
      const duration = time + " • Click to play audio";
      expect.soft(links, "Free audio newsletter links").toEqual([
        ["", destination, "_blank", ""],
        ["", destination, "_blank", ""],
        ["kg-audio-title", destination, "_blank", title],
        ["kg-audio-play-button", destination, "_blank", ""],
        ["kg-audio-duration", destination, "_blank", duration],
      ]);
      const styles = await card.evaluateAll((tables) =>
        tables.map((table) => {
          const image = table.querySelector("img.kg-audio-thumbnail");
          const play = table.querySelector(".kg-audio-play-button");
          return [
            table.getAttribute("width"),
            getComputedStyle(table).borderRadius,
            image?.getAttribute("src"),
            image && getComputedStyle(image).width,
            image && getComputedStyle(image).padding,
            image?.classList.contains("placeholder"),
            play && getComputedStyle(play).borderLeftWidth,
          ];
        }),
      );
      expect
        .soft(styles)
        .toEqual([
          [
            "100%",
            "3px",
            thumbnail ?? "https://static.ghost.org/v4.0.0/images/audio-file-icon.png",
            thumbnail ? "60px" : "24px",
            thumbnail ? "0px" : "18px",
            !thumbnail,
            "16px",
          ],
        ]);
      expect
        .soft(html.includes(src) || plaintext.includes(src) || html.includes(hidden.title))
        .toBe(false);
      const text =
        destination +
        "\n".repeat(3) +
        destination +
        "\n".repeat(6) +
        (title ? title + " [" + destination + "]" : destination) +
        "\n".repeat(10) +
        destination +
        "\n".repeat(3) +
        duration +
        " [" +
        destination +
        "]";
      expect
        .soft(await view.locator(".preheader").textContent())
        .toBe("\n".repeat(12) + text + "\n".repeat(12));
      expect.soft(plaintext.includes(text), "Audio newsletter plaintext").toBe(true);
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
          data: { [resource]: [{ title: "First recording " + resource, mobiledoc: initial }] },
        }),
      );
      const url = collection + draft.id + "/?formats=" + formats;
      const read = () => one("reopen", 200, () => staff.get(url));
      const put = (post: AdminPost, input: object) =>
        staff.put(url, { data: { [resource]: [{ updated_at: post.updated_at, ...input }] } });
      const title = "Late ferry " + resource;
      const renamed = await one("rename", 200, () => put(draft, { title }));
      expect(renamed.title).toBe(title);
      const firstText = "Ferry & bells0:00/63.91×";
      for (const post of [draft, renamed, await read()]) {
        expect(post).toMatchObject({
          status: "draft",
          mobiledoc: null,
          lexical: draft.lexical,
          html: draft.html,
          plaintext: firstText,
          excerpt: firstText,
        });
        expect(JSON.parse(post.lexical ?? "").root.children).toEqual([
          { type: "audio", ...original },
        ]);
      }
      await web(view, renamed.html ?? "", src, original.title, "63.9", cover);
      if (resource === "posts") await newsletter(renamed, original.title, "1:03", cover);
      const edit = await adminClientCall("Replace " + resource + " audio", () =>
        client[resource].edit(
          { id: draft.id, updated_at: renamed.updated_at, mobiledoc: replacement },
          { formats },
        ),
      );
      const saved = await read();
      const words = "Fog signal0:00/31×";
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
        const nodes = JSON.parse(post.lexical ?? "").root.children;
        if (changed && post === saved) nodes[1].src = path;
        expect.soft(nodes, resource + " converted audio").toEqual([
          { type: "audio", ...hidden },
          { type: "audio", ...revised },
        ]);
      }
      await web(view, saved.html ?? "", src, revised.title, "3");
      const stale = await checkedAdminJson<{ errors: object[] }>("Stale recording", 409, () =>
        put(saved, { mobiledoc: initial, updated_at: "2018-01-01T00:00:00.000Z" }),
      );
      expect(stale.errors).toMatchObject([
        {
          type: "UpdateCollisionError",
          details: { changedFields: ["lexical"], serverUpdatedAt: saved.updated_at },
        },
      ]);
      expect(await read()).toMatchObject(winner);
      const invalid = await checkedAdminJson<{ errors: object[] }>("Missing audio card", 422, () =>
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
      await web(view, await preview.text(), src, revised.title, "3");
      if (resource === "posts") await newsletter(saved, revised.title, "0:03");
      async function publicRead(post: AdminPost, live: boolean) {
        const api = await reader.get(
          "/ghost/api/content/" + resource + "/slug/" + post.slug + "/",
          { params: { key: client.contentKey, formats: "html,plaintext" } },
        );
        const page = await reader.get("/" + post.slug + "/");
        for (const response of [api, page]) {
          expect(response.status()).toBe(live ? 200 : 404);
          if (!live) expect((await response.text()).includes(audio.name)).toBe(false);
        }
        if (!live) return;
        const row = (await api.json())[resource][0];
        expect(row).toMatchObject({ id: post.id, html: saved.html, plaintext: words });
        expect(row).not.toHaveProperty("lexical");
        expect(row).not.toHaveProperty("mobiledoc");
        await web(view, await page.text(), src, revised.title, "3");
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
      if (resource === "posts") await newsletter(published, revised.title, "0:03");
    }
    for (const [url, file] of [
      [src, audio],
      [cover, artwork],
    ] as const) {
      const response = await reader.get(url);
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toBe(file.mimeType);
      expect((await response.body()).equals(file.buffer)).toBe(true);
    }

    // Only src is a URL property. A relative thumbnail stays relative in
    // the document and email, while the web HTML points to the full URL.
    const empty = { type: "audio", src: null, thumbnailSrc: cover };
    const relative = {
      type: "audio",
      version: 1,
      src: path.replace("/media/", "/media//"),
      thumbnailSrc: new URL(cover).pathname,
      title: null,
      duration: null,
    };
    const lexical = JSON.stringify({
      root: { type: "root", version: 1, children: [empty, relative] },
    });
    const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>(
      "Direct Lexical audio",
      201,
      () =>
        staff.post(admin + "posts/", {
          params: { formats },
          data: { posts: [{ title: "Direct audio", lexical }] },
        }),
    );
    expect(JSON.parse(posts[0].lexical ?? "").root.children).toEqual([empty, { ...relative, src }]);
    await web(view, posts[0].html ?? "", src, "", "0", cover);
    await newsletter(posts[0], "", "0:00", relative.thumbnailSrc);
  } finally {
    await browser.close();
    await reader.dispose();
    await staff.dispose();
    await site.stop();
  }
});

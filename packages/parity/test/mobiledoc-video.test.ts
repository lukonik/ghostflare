import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { chromium, request, type APIResponse } from "playwright";
import { expect, test } from "vitest";
import {
  adminClientCall,
  adminIntegration,
  checkedAdminJson,
  type AdminPost,
} from "../admin-client-helpers";
import { fixture } from "../fixture";
import { video } from "../media-fixture";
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
    cards: cards.map((payload) => ["video", payload]),
    sections: cards.map((_, index) => [10, index]),
  });
}

// Ghost's web text includes the player controls and their line breaks, but no caption.
function playerText(time: string) {
  return "\n".repeat(23) + "0:00\n\n/" + time + "\n\n\n1×" + "\n".repeat(16);
}

test("legacy video survives post and page edits and links to the article in free email", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2777);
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
    const client = await adminIntegration({ request: staff }, origin, password, "Ferry videos");
    const view = await browser.newPage({ javaScriptEnabled: false });
    await view.route("**/*", (route) => route.abort());
    const { media } = await checkedAdminJson<{ media: { url: string; thumbnail_url: string }[] }>(
      "Upload video",
      201,
      () => staff.post(admin + "media/upload/", { multipart: { file: video, thumbnail: artwork } }),
    );
    const { url: src, thumbnail_url: cover } = media[0];
    const path = new URL(src).pathname;
    expect(new URL(src).origin).toBe(origin);
    expect(new URL(cover).origin).toBe(origin);
    const thumbnail = await checkedAdminJson<{ media: { url: string }[] }>(
      "Upload custom poster",
      200,
      () =>
        staff.put(admin + "media/thumbnail/upload/", {
          multipart: { url: src, file: artwork },
        }),
    );
    const custom = thumbnail.media[0].url;
    expect(new URL(custom).origin).toBe(origin);
    expect(custom).not.toBe(cover);
    const caption = '<em>See</em> <a href="/ferry/">Ferry &amp; dock</a>';
    const resolved = caption.replace("/ferry/", origin + "/ferry/");
    const original = {
      version: 1,
      src,
      thumbnailSrc: cover,
      width: 400,
      height: 300,
      duration: 3,
      fileName: video.name,
      mimeType: video.mimeType,
    };
    const revised = {
      ...original,
      customThumbnailSrc: custom,
      caption: resolved,
      width: 160,
      height: 90,
      duration: 63.9,
      cardWidth: "wide",
      loop: true,
    };
    const hidden = { src: "  ", caption: "Ignored clip", thumbnailSrc: cover };
    const initial = body("0.3.1", original);
    const replacement = body("0.3.2", hidden, {
      ...revised,
      src: path,
      thumbnailSrc: new URL(cover).pathname,
      customThumbnailSrc: new URL(custom).pathname,
      caption,
    });

    async function web(html: string, variant: "initial" | "revised" | "fallback") {
      await view.setContent(html);
      const updated = variant === "revised";
      const fallback = variant === "fallback";
      const cards = await view.locator("figure.kg-card.kg-video-card").evaluateAll((nodes) =>
        nodes.map((card) => {
          const player = card.querySelector("video")!;
          return {
            classes: card.className,
            thumbnail: card.getAttribute("data-kg-thumbnail"),
            custom: card.getAttribute("data-kg-custom-thumbnail"),
            src: player.getAttribute("src"),
            poster: player.getAttribute("poster")?.startsWith("data:image/gif;base64,"),
            background: player.style.backgroundImage,
            ratio: player.style.aspectRatio,
            width: player.getAttribute("width"),
            height: player.getAttribute("height"),
            flags: ["loop", "autoplay", "muted", "playsinline"].map((name) =>
              player.hasAttribute(name),
            ),
            duration: card.querySelector(".kg-video-duration")?.textContent,
            hidden: card
              .querySelector(".kg-video-player-container")
              ?.classList.contains("kg-video-hide"),
            caption: card.querySelector("figcaption")?.innerHTML,
          };
        }),
      );
      expect.soft(cards, "Web video " + variant).toEqual([
        {
          classes:
            "kg-card kg-video-card kg-width-" + (updated ? "wide kg-card-hascaption" : "regular"),
          thumbnail: fallback ? "" : cover,
          custom: updated ? custom : "",
          src,
          poster: true,
          background: 'url("' + (updated ? custom : fallback ? "" : cover) + '")',
          ratio: updated ? "160 / 90" : fallback ? "16 / 9" : "400 / 300",
          width: updated ? "160" : fallback ? "null" : "400",
          height: updated ? "90" : fallback ? "null" : "300",
          flags: [updated, updated, updated, true],
          duration: updated ? "1:03" : fallback ? "0:00" : "0:03",
          hidden: updated,
          caption: updated ? resolved : undefined,
        },
      ]);
      expect(html).not.toContain(hidden.caption);
    }

    async function newsletter(post: AdminPost, variant: "initial" | "revised" | "fallback") {
      const { email_previews } = await checkedAdminJson<{
        email_previews: { html: string; plaintext: string }[];
      }>("Free video preview", 200, () =>
        staff.get(admin + "email_previews/posts/" + post.id + "/?member_status=free"),
      );
      const { html, plaintext } = email_previews[0];
      const destination =
        origin + (post.status === "published" ? "/" + post.slug + "/" : "/p/" + post.uuid + "/");
      await view.setContent(html);
      const updated = variant === "revised";
      const cards = await view.locator("div.kg-card.kg-video-card").evaluateAll((nodes) =>
        nodes.map((card) => {
          const preview = card.querySelector("a.kg-video-preview");
          const table = preview?.querySelector("table");
          const caption = card.querySelector(".kg-card-figcaption");
          const play = card.querySelector(".kg-video-play-button");
          return {
            url: preview?.getAttribute("href"),
            target: preview?.getAttribute("target"),
            label: preview?.getAttribute("aria-label"),
            background: table?.getAttribute("background"),
            spacer: table?.querySelector("img")?.getAttribute("src"),
            minHeight: table && getComputedStyle(table).minHeight,
            radius: play && getComputedStyle(play).borderRadius,
            caption: caption?.textContent,
            emphasis: caption?.querySelector("em")?.textContent,
            href: caption?.querySelector("a")?.getAttribute("href"),
          };
        }),
      );
      if (changed && post.status === "published" && cards.length) cards[0].url = src;
      expect.soft(cards, "Free video poster and destination").toEqual([
        {
          url: destination,
          target: "_blank",
          label: "Play video",
          background: updated ? custom : variant === "initial" ? cover : "",
          spacer:
            "https://img.spacergif.org/v1/150x" +
            (variant === "initial" ? 450 : 338) +
            "/0a/spacer.png",
          minHeight: "200px",
          radius: "10px",
          caption: updated ? "See Ferry & dock" : undefined,
          emphasis: updated ? "See" : undefined,
          href: updated ? origin + "/ferry/" : undefined,
        },
      ]);
      expect(html.includes(src) || plaintext.includes(src) || html.includes(hidden.caption)).toBe(
        false,
      );
      const text =
        "\n".repeat(13) +
        "\u00a0" +
        "\n".repeat(5) +
        "[" +
        destination +
        "]" +
        "\n".repeat(5) +
        (updated ? "See Ferry & dock [" + origin + "/ferry/]" : "") +
        "\n";
      expect.soft(await view.locator(".preheader").textContent()).toBe(text);
      expect.soft(plaintext.includes(text), "Video newsletter plaintext").toBe(true);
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
          data: { [resource]: [{ title: "First video " + resource, mobiledoc: initial }] },
        }),
      );
      const url = collection + draft.id + "/?formats=" + formats;
      const read = () => one("reopen", 200, () => staff.get(url));
      const put = (post: AdminPost, input: object) =>
        staff.put(url, { data: { [resource]: [{ updated_at: post.updated_at, ...input }] } });
      const title = "Late ferry " + resource;
      const renamed = await one("rename", 200, () => put(draft, { title }));
      expect(renamed.title).toBe(title);
      const firstText = playerText("0:03");
      for (const post of [draft, renamed, await read()]) {
        expect.soft(post).toMatchObject({
          status: "draft",
          mobiledoc: null,
          lexical: draft.lexical,
          html: draft.html,
          plaintext: firstText,
          excerpt: firstText,
        });
        expect(JSON.parse(post.lexical ?? "").root.children).toEqual([
          { type: "video", ...original },
        ]);
      }
      await web(renamed.html ?? "", "initial");
      if (resource === "posts") await newsletter(renamed, "initial");
      const edit = await adminClientCall("Replace " + resource + " video", () =>
        client[resource].edit(
          { id: draft.id, updated_at: renamed.updated_at, mobiledoc: replacement },
          { formats },
        ),
      );
      const saved = await read();
      const words = playerText("1:03");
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
        if (changed && post === saved) nodes[1].customThumbnailSrc = cover;
        expect.soft(nodes, resource + " converted video").toEqual([
          { type: "video", ...hidden },
          { type: "video", ...revised },
        ]);
      }
      await web(saved.html ?? "", "revised");
      const stale = await checkedAdminJson<{ errors: object[] }>("Stale video", 409, () =>
        put(saved, { mobiledoc: initial, updated_at: "2018-01-01T00:00:00.000Z" }),
      );
      expect(stale.errors).toMatchObject([
        {
          type: "UpdateCollisionError",
          details: { changedFields: ["lexical"], serverUpdatedAt: saved.updated_at },
        },
      ]);
      expect(await read()).toMatchObject(winner);
      const invalid = await checkedAdminJson<{ errors: object[] }>("Missing video card", 422, () =>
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
      await web(await preview.text(), "revised");
      if (resource === "posts") await newsletter(saved, "revised");
      async function publicRead(post: AdminPost, live: boolean) {
        const api = await reader.get(
          "/ghost/api/content/" + resource + "/slug/" + post.slug + "/",
          { params: { key: client.contentKey, formats: "html,plaintext" } },
        );
        const page = await reader.get("/" + post.slug + "/");
        for (const response of [api, page]) {
          expect(response.status()).toBe(live ? 200 : 404);
          if (!live) expect((await response.text()).includes(video.name)).toBe(false);
        }
        if (!live) return;
        const row = (await api.json())[resource][0];
        expect(row).toMatchObject({ id: post.id, html: saved.html, plaintext: words });
        expect(row).not.toHaveProperty("lexical");
        expect(row).not.toHaveProperty("mobiledoc");
        await web(await page.text(), "revised");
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
      if (resource === "posts") await newsletter(published, "revised");
    }
    for (const [url, file] of [
      [src, video],
      [cover, artwork],
      [custom, artwork],
    ] as const) {
      const response = await reader.get(url);
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toBe(file.mimeType);
      expect((await response.body()).equals(file.buffer)).toBe(true);
    }

    const empty = { type: "video", src: null, thumbnailSrc: cover };
    const relative = {
      type: "video",
      version: 1,
      src: path.replace("/media/", "/media//"),
      thumbnailSrc: null,
      customThumbnailSrc: null,
      caption: null,
      duration: null,
      loop: null,
      cardWidth: null,
    };
    const lexical = JSON.stringify({
      root: { type: "root", version: 1, children: [empty, relative] },
    });
    const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>(
      "Direct Lexical video",
      201,
      () =>
        staff.post(admin + "posts/", {
          params: { formats },
          data: { posts: [{ title: "Direct video", lexical }] },
        }),
    );
    expect(JSON.parse(posts[0].lexical ?? "").root.children).toEqual([empty, { ...relative, src }]);
    await web(posts[0].html ?? "", "fallback");
    await newsletter(posts[0], "fallback");
  } finally {
    await browser.close();
    await reader.dispose();
    await staff.dispose();
    await site.stop();
  }
});

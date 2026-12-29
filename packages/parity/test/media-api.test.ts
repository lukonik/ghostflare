import { readFileSync } from "node:fs";
import type { APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { audio, video as crossing } from "../media-fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const files = admin + "files/upload/";
const media = admin + "media/upload/";
const thumbnail = admin + "media/thumbnail/upload/";
const chart = {
  name: "Tide Chart.txt",
  mimeType: "text/plain",
  buffer: Buffer.from("Low tide at noon\n"),
};
const video = { ...crossing, name: "Tide Video.mp4" };
const artwork = {
  name: "Ferry.png",
  mimeType: "image/png",
  buffer: readFileSync(new URL("../ferry.png", import.meta.url)),
};

async function rejected(response: APIResponse, status: number, type: string, message: string) {
  expect(response.status()).toBe(status);
  expect((await response.json()).errors).toMatchObject([{ type, message }]);
}

async function checkObject(url: string, expected: Buffer, type: string) {
  for (const method of ["GET", "HEAD"]) {
    // Compare the stored length before HTTP transport compression.
    const result = await fetch(url, {
      method,
      redirect: "manual",
      headers: { "Accept-Encoding": "identity" },
    });
    expect(result.status).toBe(200);
    expect(result.headers.get("content-type")).toBe(type);
    expect(result.headers.get("x-content-type-options")).toBe("nosniff");
    expect(result.headers.get("content-length")).toBe(String(expected.length));
    expect(result.headers.get("cache-control")).toBe("public, max-age=31536000");
    expect(result.headers.get("accept-ranges")).toBe("bytes");
    const bytes = Buffer.from(await result.arrayBuffer());
    expect(bytes.equals(method === "GET" ? expected : Buffer.alloc(0))).toBe(true);
    if (method === "GET") {
      const etag = result.headers.get("etag");
      assert(etag);
      const cached = await fetch(url, {
        headers: {
          "Accept-Encoding": "identity",
          "If-None-Match": etag,
          "Cache-Control": "max-age=0",
        },
      });
      expect(cached.status).toBe(304);
      expect((await cached.arrayBuffer()).byteLength).toBe(0);
    }
  }
}

async function checkFileRanges(url: string) {
  const identity = { "Accept-Encoding": "identity" };
  const full = await fetch(url, { headers: identity, redirect: "manual" });
  expect(full.status).toBe(200);
  expect(full.headers.get("content-range")).toBeNull();
  expect(full.headers.get("content-length")).toBe("17");
  expect(full.headers.get("content-type")).toBe("text/plain");
  expect(full.headers.get("accept-ranges")).toBe("bytes");
  expect(Buffer.from(await full.arrayBuffer())).toEqual(chart.buffer);
  const etag = full.headers.get("etag");
  const modified = full.headers.get("last-modified");
  assert(etag && modified);
  expect(etag).toMatch(/^(?:W\/)?"[^"]+"$/);
  expect(new Date(modified).toUTCString()).toBe(modified);
  const older = new Date(Date.parse(modified) - 86_400_000).toUTCString();
  const unsatisfiable = "Range not satisfiable for provided Range header.";
  for (const method of ["GET", "HEAD"]) {
    for (const [spec, validator, status, contentRange, body] of [
      ["0-2,3-5", null, 206, "bytes 0-5/17", "Low ti"],
      ["5-7,0-2,2-4", null, 206, "bytes 0-7/17", "Low tide"],
      ["1-4", modified, 206, "bytes 1-4/17", "ow t"],
      ["1-4", older, 200, null, "Low tide at noon\n"],
      ["1-4", etag, 206, "bytes 1-4/17", "ow t"],
      ["1-4", '"different"', 200, null, "Low tide at noon\n"],
      ["17-", modified, 416, "bytes */17", unsatisfiable],
      ["17-", older, 200, null, "Low tide at noon\n"],
    ] as const) {
      const headers = new Headers({ ...identity, Range: "bytes=" + spec });
      if (validator) headers.set("If-Range", validator);
      const result = await fetch(url, { method, headers, redirect: "manual" });
      expect(result.status).toBe(status);
      expect(result.headers.get("content-range")).toBe(contentRange);
      expect(result.headers.get("content-length")).toBe(String(body.length));
      expect(result.headers.get("accept-ranges")).toBe("bytes");
      expect(result.headers.get("etag")).toBe(etag);
      expect(result.headers.get("last-modified")).toBe(modified);
      expect(result.headers.get("content-type")).toBe(
        status === 416 ? "text/plain; charset=utf-8" : "text/plain",
      );
      const bytes = Buffer.from(await result.arrayBuffer());
      if (import.meta.env.MODE === "changed-slice" && method === "GET" && spec === "5-7,0-2,2-4")
        bytes[0] ^= 1;
      expect(bytes).toEqual(Buffer.from(method === "HEAD" ? "" : body));
    }
  }
  const restored = await fetch(url, { headers: identity, redirect: "manual" });
  expect(restored.status).toBe(200);
  expect(restored.headers.get("content-range")).toBeNull();
  expect(restored.headers.get("content-type")).toBe("text/plain");
  expect(restored.headers.get("content-length")).toBe("17");
  expect(restored.headers.get("accept-ranges")).toBe("bytes");
  expect(restored.headers.get("etag")).toBe(etag);
  expect(restored.headers.get("last-modified")).toBe(modified);
  expect(Buffer.from(await restored.arrayBuffer())).toEqual(chart.buffer);
}

async function checkRanges(url: string, bytes: Buffer) {
  const size = bytes.length;
  const range = (value: string) => fetch(url, { headers: { Range: "bytes=" + value } });
  for (const [header, start, end] of [
    ["1-4", 1, 4],
    ["-3", size - 3, size - 1],
    ["20-", 20, size - 1],
  ] as const) {
    const part = await range(header);
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe(`bytes ${start}-${end}/${size}`);
    expect(part.headers.get("content-length")).toBe(String(end - start + 1));
    expect(Buffer.from(await part.arrayBuffer()).equals(bytes.subarray(start, end + 1))).toBe(true);
  }
  const disjoint = await range("0-2,5-7");
  expect(disjoint.status).toBe(200);
  expect(Buffer.from(await disjoint.arrayBuffer()).equals(bytes)).toBe(true);
  const missing = await range(size + "-");
  expect(missing.status).toBe(416);
  expect(missing.headers.get("content-range")).toBe("bytes */" + size);
  expect(await missing.text()).toBe("Range not satisfiable for provided Range header.");
}

// Ghost's e2e-api/admin/{files,media} and e2e-frontend/static-files, through
// the public HTTP interface with the same upload bytes on each publication.
test("Reject bad uploads, keep downloads and thumbnails distinct and seek through media", async () => {
  await withMemberPublication(
    async ({ page, password, origin, read }) => {
      const api = page.request;
      for (const [path, file] of [
        [files, chart],
        [media, video],
      ] as const) {
        const denied = await api.post(path, { multipart: { file } });
        expect(denied.status()).toBe(403);
        expect((await denied.json()).errors[0].type).toBe("NoPermissionError");
      }
      expect(
        (
          await api.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      for (const [path, message] of [
        [files, "Please select a file."],
        [media, "Please select a media file."],
      ]) {
        await rejected(
          await api.post(path, { multipart: { ref: "missing" } }),
          422,
          "ValidationError",
          message,
        );
      }
      const unsupported = "UnsupportedMediaTypeError";
      await rejected(
        await api.post(media, {
          headers: { "Content-Type": "multipart/form-data; boundary=unclosed" },
          data: '--unclosed\r\nContent-Disposition: form-data; name="file"; filename="Tide.mp4"\r\nContent-Type: video/mp4\r\n\r\npartial',
        }),
        400,
        "BadRequestError",
        "The request could not be understood.",
      );
      await rejected(
        await api.post(files, { multipart: { file: { ...chart, name: "Tide Chart.unknown" } } }),
        415,
        unsupported,
        "The file type you uploaded is not supported. You can zip your file and upload it as a .zip.",
      );
      for (const file of [chart, { ...video, mimeType: "text/plain" }]) {
        await rejected(
          await api.post(media, { multipart: { file } }),
          415,
          unsupported,
          "Please select a valid media file.",
        );
      }
      await rejected(
        await api.post(media, { multipart: { file: video, thumbnail: chart } }),
        415,
        unsupported,
        "Please select a valid thumbnail.",
      );

      const upload = async (file: typeof chart) => {
        const response = await api.post(files, { multipart: { file, ref: file.name } });
        expect(response.status()).toBe(201);
        const payload = await response.json();
        const url: string = payload.files[0].url;
        expect(payload).toEqual({ files: [{ url, ref: file.name }] });
        expect(new URL(url).origin).toBe(origin);
        return url;
      };
      const fileUrl = await upload(chart);
      expect(new URL(fileUrl).pathname).toMatch(
        /^\/content\/files\/\d{4}\/\d{2}\/Tide-Chart\.txt$/,
      );
      const retry = Buffer.from("New chart\n");
      const next = await upload({ ...chart, buffer: retry });
      expect(next).toBe(fileUrl.replace(".txt", "-1.txt"));
      await checkObject(next, retry, "text/plain");
      await checkObject(fileUrl, chart.buffer, "text/plain");
      await checkFileRanges(fileUrl);
      const html = Buffer.from("<b>Waterfront</b>");
      const inert = await upload({ name: "Harbor.html", mimeType: "text/html", buffer: html });
      await checkObject(inert, html, "text/plain");

      const result = await api.post(media, {
        multipart: { file: video, thumbnail: artwork, ref: "deck" },
      });
      expect(result.status()).toBe(201);
      const payload = await result.json();
      const url: string = payload.media[0].url;
      expect(new URL(url).origin).toBe(origin);
      expect(new URL(url).pathname).toMatch(/^\/content\/media\/\d{4}\/\d{2}\/Tide-Video\.mp4$/);
      const original = url.replace(".mp4", "_thumb.png");
      expect(payload).toEqual({ media: [{ url, thumbnail_url: original, ref: "deck" }] });
      const custom = url.replace(".mp4", "_thumb-1.png");
      const changed = await api.put(thumbnail, { multipart: { url, file: artwork } });
      expect(changed.status()).toBe(200);
      expect(await changed.json()).toEqual({ media: [{ url: custom, ref: null }] });
      for (const path of [original, custom]) await checkObject(path, artwork.buffer, "image/png");
      await checkObject(url, video.buffer, "video/mp4");
      await checkRanges(url, video.buffer);
      const song = await api.post(media, { multipart: { file: audio } });
      expect(song.status()).toBe(201);
      const track = (await song.json()).media[0];
      expect(track).toEqual({
        url: url.replace("Tide-Video.mp4", audio.name),
        thumbnail_url: null,
        ref: null,
      });
      await checkObject(track.url, audio.buffer, "audio/wav");
      await checkRanges(track.url, audio.buffer);
      const cover = await api.put(thumbnail, {
        multipart: { url: track.url, file: artwork, ref: "cover" },
      });
      expect(cover.status()).toBe(200);
      const image = track.url.replace(".wav", "_thumb.png");
      expect(await cover.json()).toEqual({ media: [{ url: image, ref: "cover" }] });
      await checkObject(image, artwork.buffer, "image/png");
      for (const [path, message] of [
        [url, "Media file not found"],
        [fileUrl, "File not found"],
      ]) {
        const missing = await fetch(path.replace("Tide-", "Missing-"));
        expect(missing.status).toBe(404);
        expect(await missing.text()).toBe(message);
      }

      const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key, "Missing publication key");
      const download = {
        type: "file",
        src: fileUrl,
        fileTitle: "Tide <guide>",
        fileName: chart.name,
        fileSize: chart.buffer.length,
      };
      const clip = {
        type: "video",
        src: url,
        thumbnailSrc: original,
        customThumbnailSrc: custom,
        width: 160,
        height: 90,
        duration: 2.94,
        caption: "<em>Boarding</em>",
        loop: true,
        cardWidth: "wide",
      };
      const documentWith = (...cards: object[]) =>
        JSON.stringify({
          root: {
            type: "root",
            version: 1,
            format: "",
            direction: null,
            indent: 0,
            children: cards.map((card) => ({ version: 1, ...card })),
          },
        });
      const recording = {
        type: "audio",
        src: track.url,
        thumbnailSrc: image,
        duration: 3,
        title: "Signal & bell",
      };
      const lexical = documentWith(download, recording, clip);
      const posts = admin + "posts/";
      const formats = "?formats=lexical,html";
      const created = await api.post(posts + formats, {
        data: { posts: [{ title: "Tides", lexical }] },
      });
      expect(created.status()).toBe(201);
      const [draft] = (await created.json()).posts;
      const path = posts + draft.id + "/" + formats;
      const update = (updated_at: string, fields: object) =>
        api.put(path, { data: { posts: [{ updated_at, ...fields }] } });
      expect(JSON.parse(draft.lexical)).toEqual(JSON.parse(lexical));
      expect(draft.html).toContain('kg-file-card-title">Tide &lt;guide&gt;</div>');
      expect(draft.html).toContain('kg-file-card-filesize">17 Bytes</div>');
      expect(draft.html).toContain('kg-audio-title">Signal &amp; bell</div>');
      expect(draft.html).toContain(
        `src="${image}" alt="audio-thumbnail" class="kg-audio-thumbnail"`,
      );
      expect(draft.html).toContain("kg-video-card kg-width-wide kg-card-hascaption");
      expect(draft.html).toContain(`url('${custom}')`);
      expect(draft.html).toContain('loop="" autoplay="" muted="" playsinline=""');
      expect(draft.html).toContain("<figcaption><em>Boarding</em></figcaption>");
      if (worker) {
        for (const card of [
          { ...download, src: url },
          { ...clip, src: "blob:temporary" },
          { ...clip, customThumbnailSrc: "https://invalid.example/image.png" },
          { ...clip, src: "", customThumbnailSrc: "https://invalid.example/image.png" },
          { ...clip, src: "", caption: "<iframe></iframe>" },
          { ...clip, caption: "<iframe></iframe>" },
          { ...download, visibility: { emailOnly: true } },
        ]) {
          const invalid = await update(draft.updated_at, { lexical: documentWith(card) });
          expect(invalid.status()).toBe(422);
        }
        const [unchanged] = (await (await api.get(path)).json()).posts;
        expect(unchanged).toMatchObject({ lexical: draft.lexical, updated_at: draft.updated_at });
      }
      const published = await update(draft.updated_at, { status: "published" });
      expect(published.status()).toBe(200);
      const [post] = (await published.json()).posts;
      const readers = [
        "/" + post.slug + "/",
        "/ghost/api/content/posts/slug/" + post.slug + "/?key=" + key,
      ];
      for (const visible of [true, false]) {
        if (!visible)
          expect((await update(post.updated_at, { visibility: "members" })).status()).toBe(200);
        const feed = await read("/rss/");
        expect(feed.status).toBe(200);
        const xml = await feed.text();
        if (visible) {
          expect(xml).toContain(fileUrl);
          expect(xml).toContain(track.url);
          expect(xml).toMatch(/<audio [^>]*controls/);
          expect(xml).toMatch(/<video [^>]*controls/);
          expect(xml).toContain(`poster="${custom}"`);
          expect(xml).not.toMatch(
            /kg-audio-player|kg-video-overlay|kg-video-player|kg-audio-title/,
          );
        } else {
          for (const value of [fileUrl, url, custom, original, track.url, image])
            expect(xml.includes(value)).toBe(false);
        }
        for (const warm of [false, true])
          for (const [index, reader] of readers.entries()) {
            const response = await read(reader);
            expect(response.status).toBe(200);
            if (worker)
              expect(response.headers.get("x-ghostflare-cache")).toBe(warm ? "HIT" : "MISS");
            const body = await response.text();
            if (visible)
              expect(
                index === 0
                  ? body.includes(draft.html)
                  : JSON.parse(body).posts[0].html === draft.html,
              ).toBe(true);
            else
              for (const value of [
                fileUrl,
                url,
                custom,
                original,
                track.url,
                image,
                "Signal",
                "Boarding",
              ])
                expect(body.includes(value)).toBe(false);
          }
      }
      // As in Ghost, restricting a post does not revoke a known public media URL.
      await checkObject(url, video.buffer, "video/mp4");
    },
    { port: 2440, secondReader: true },
  );
});

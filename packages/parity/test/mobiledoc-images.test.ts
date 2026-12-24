import { randomUUID } from "node:crypto";
import { chromium, request, type APIResponse } from "playwright";
import { expect, test } from "vitest";
import {
  adminClientCall,
  adminIntegration,
  checkedAdminJson,
  type AdminPost,
} from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { createResponsiveImage, imageSizeUrl } from "../responsive-fixture";
import { disposableGhost } from "../target";

const formats = "mobiledoc,lexical,html,plaintext";
const changed = import.meta.env.MODE === "changed";
const start = "Ferries depart here.";
const end = "Board on the left.";
const text = start + "\n\n" + end;

function mobiledoc(payload: object, version = "0.3.1") {
  return JSON.stringify({
    version,
    atoms: [],
    cards: [["image", payload]],
    markups: [],
    sections: [
      [1, "p", [[0, [], 0, start]]],
      [10, 0],
      [1, "p", [[0, [], 0, end]]],
    ],
  });
}

function checkBody(post: AdminPost, image: object, html: string) {
  expect.soft(post).toMatchObject({ mobiledoc: null, html, plaintext: text, excerpt: text });
  const nodes = JSON.parse(post.lexical ?? "").root.children;
  expect(nodes).toMatchObject([
    { type: "paragraph", children: [{ text: start }] },
    { type: "image" },
    { type: "paragraph", children: [{ text: end }] },
  ]);
  expect.soft(nodes[1]).toEqual({ type: "image", ...image });
}

function web(figure: string) {
  return "<p>" + start + "</p>" + figure + "<p>" + end + "</p>";
}

test("Admin keeps converted image fields, rich captions and separate email sizing on posts and pages", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2763);
  const { origin } = site;
  const staff = await request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  const reader = await request.newContext({ baseURL: origin });
  try {
    if ("start" in site) site.start();
    const password = randomUUID();
    const { email, name, site: blogTitle } = fixture;
    await checkedAdminJson("Owner setup", 201, () =>
      staff.post(admin + "authentication/setup/", {
        data: { setup: [{ blogTitle, name, email, password }] },
      }),
    );
    const client = await adminIntegration(
      { request: staff },
      origin,
      password,
      "Ferry photographs",
    );
    const browser = await chromium.launch({ channel: "chrome" });
    const file = await createResponsiveImage(await browser.newPage()).finally(() =>
      browser.close(),
    );
    const upload = await checkedAdminJson<{ images: { url: string }[] }>(
      "Upload panorama",
      201,
      () => staff.post(admin + "images/upload/", { multipart: { file } }),
    );
    const src = upload.images[0].url;
    expect(new URL(src).origin).toBe(origin);
    const candidates = [600, 1000, 1600]
      .map((size) => imageSizeUrl(src, size) + " " + size + "w")
      .concat(src + " 1800w")
      .join(", ");
    const original = {
      version: 1,
      src,
      width: 1800,
      height: 700,
      alt: "The first ferry",
      caption: "<span>First ferry</span>",
      cardWidth: "regular",
      title: "",
      href: "",
    };
    const first = web(
      `<figure class="kg-card kg-image-card kg-card-hascaption"><img src="${src}" class="kg-image" alt="The first ferry" loading="lazy" width="1800" height="700" srcset="${candidates}" sizes="(min-width: 720px) 720px"><figcaption><span>First ferry</span></figcaption></figure>`,
    );
    const replacement = {
      ...original,
      src: new URL(src).pathname,
      cardWidth: "wide",
      href: "/boarding/",
      alt: 'A "boat" & its dock',
      title: "Boat's dock",
      caption: '<span>Ferry</span> <a href="/times/">times</a>',
    };
    const revised = {
      ...replacement,
      src,
      href: origin + "/boarding/",
      caption: `<span>Ferry</span> <a href="${origin}/times/">times</a>`,
    };
    const classes = "kg-card kg-image-card kg-width-wide kg-card-hascaption";
    const attributes = `class="kg-image" alt="A &quot;boat&quot; &amp; its dock" loading="lazy" title="Boat's dock"`;
    const last = web(
      `<figure class="${classes}"><a href="${revised.href}"><img src="${src}" ${attributes} width="1800" height="700" srcset="${candidates}" sizes="(min-width: 1200px) 1200px"></a><figcaption>${revised.caption}</figcaption></figure>`,
    );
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
      const create = (title: string, body: string) =>
        one(title, 201, () =>
          staff.post(collection, {
            params: { formats },
            data: { [resource]: [{ title, mobiledoc: body }] },
          }),
        );
      const draft = await create("Panorama " + resource, mobiledoc(original));
      checkBody(draft, original, first);
      const path = collection + draft.id + "/?formats=" + formats;
      const read = () => one("reopen", 200, () => staff.get(path));
      const put = (saved: AdminPost, input: object) =>
        staff.put(path, { data: { [resource]: [{ updated_at: saved.updated_at, ...input }] } });
      const title = "Later crossing " + resource;
      const renamed = await one("rename", 200, () => put(draft, { title }));
      for (const item of [renamed, await read()]) {
        expect(item).toMatchObject({
          title,
          lexical: draft.lexical,
          updated_at: renamed.updated_at,
        });
        checkBody(item, original, first);
      }
      const body = mobiledoc(replacement, "0.3.2");
      const updated = await adminClientCall("Replace " + resource + " image", () =>
        client[resource].edit(
          { id: draft.id, updated_at: renamed.updated_at, mobiledoc: body },
          { formats },
        ),
      );
      checkBody(updated, revised, last);
      const saved = await read();
      checkBody(saved, revised, last);
      const winner = {
        title,
        status: "draft",
        updated_at: updated.updated_at,
        lexical: updated.lexical,
        html: last,
        mobiledoc: null,
      };
      expect(saved).toMatchObject(winner);
      const observed = changed
        ? saved.lexical?.replace('"type":"image"', '"type":"gif"')
        : saved.lexical;
      expect.soft(observed, resource + " retains the image node").toBe(updated.lexical);
      const stale = "2018-01-01T00:00:00.000Z";
      for (const submitted of [mobiledoc(original), body]) {
        const conflict = await checkedAdminJson<{ errors: object[] }>("Stale image", 409, () =>
          put(saved, { mobiledoc: submitted, updated_at: stale }),
        );
        expect(conflict.errors).toMatchObject([
          {
            type: "UpdateCollisionError",
            details: { changedFields: ["lexical"], serverUpdatedAt: saved.updated_at },
          },
        ]);
        expect(await read()).toMatchObject(winner);
      }
      const invalid = await checkedAdminJson<{ errors: object[] }>("Invalid card", 422, () =>
        put(saved, { mobiledoc: JSON.stringify({ ...JSON.parse(body), sections: [[10, 99]] }) }),
      );
      expect(invalid.errors).toMatchObject([
        { type: "ValidationError", context: "Invalid mobiledoc structure." },
      ]);
      expect(await read()).toMatchObject(winner);
      const preview = await reader.get("/p/" + saved.uuid + "/?member_status=free");
      expect(preview.status()).toBe(200);
      expect((await preview.text()).includes(last), "UUID image preview").toBe(true);
      if (resource === "posts") {
        const { email_previews } = await checkedAdminJson<{
          email_previews: { html: string; plaintext: string }[];
        }>("Free email preview", 200, () =>
          staff.get(admin + "email_previews/posts/" + saved.id + "/?member_status=free"),
        );
        const { html, plaintext } = email_previews[0];
        // Compare the card independently of inlined CSS and equivalent quote encodings.
        const normalized = html.replace(/ style="[^"]*"/g, "").replaceAll("&#39;", "'");
        const emailSrc = imageSizeUrl(src, 1600);
        const emailCard = `<div class="${classes}"><a href="${revised.href}" target="_blank"><img src="${emailSrc}" ${attributes} width="600" height="233"></a><div class="kg-card-figcaption"><span>Ferry</span> <a href="${origin}/times/" target="_blank">times</a></div></div>`;
        const actual = changed ? normalized.replace(emailSrc, src) : normalized;
        expect
          .soft(actual.includes(emailCard), "Email uses a 1600px asset at 600px display width")
          .toBe(true);
        expect(
          plaintext.includes(
            start + "\n\n" + revised.href + "Ferry times [" + origin + "/times/]\n\n" + end,
          ),
        ).toBe(true);
        const retina = await reader.get(emailSrc);
        expect(retina.status()).toBe(200);
        expect(retina.headers()["content-type"]).toBe("image/png");
        expect((await retina.body()).readUInt32BE(16)).toBe(1600);
      }
      async function publicRead(item: AdminPost, published: boolean) {
        const api = await reader.get(
          "/ghost/api/content/" + resource + "/slug/" + item.slug + "/",
          { params: { key: client.contentKey, formats: "html,plaintext" } },
        );
        const page = await reader.get("/" + item.slug + "/");
        for (const response of [api, page]) {
          expect(response.status()).toBe(published ? 200 : 404);
          if (!published) expect((await response.text()).includes(src)).toBe(false);
        }
        if (published) {
          const entry = (await api.json())[resource][0];
          expect(entry).toMatchObject({ id: item.id, html: last, plaintext: text });
          expect(entry).not.toHaveProperty("lexical");
          expect(entry).not.toHaveProperty("mobiledoc");
          expect((await page.text()).includes(last), "Source image card").toBe(true);
        }
      }
      await publicRead(saved, false);
      const published = await one("publish", 200, () => put(saved, { status: "published" }));
      expect(published).toMatchObject({ status: "published", title, lexical: saved.lexical });
      checkBody(published, revised, last);
      await publicRead(published, true);

      // No navigation to the external asset. A payload type cannot replace the card type.
      const remote = {
        src: "https://assets.example.invalid/route.gif",
        width: 398,
        height: 224,
        caption: "",
        href: "https://example.invalid/store/#/",
      };
      const gif = await create(
        "Animation " + resource,
        mobiledoc({ ...remote, type: "gif" }, "0.3.2"),
      );
      checkBody(
        gif,
        remote,
        web(
          `<figure class="kg-card kg-image-card"><a href="${remote.href}"><img src="${remote.src}" class="kg-image" alt="" loading="lazy" width="398" height="224"></a></figure>`,
        ),
      );
      const empty = { src: "", caption: "Omitted" };
      checkBody(await create("Blank " + resource, mobiledoc(empty)), empty, web(""));
      const bare = { src, alt: null, caption: null, href: null, cardWidth: null };
      checkBody(
        await create("Bare " + resource, mobiledoc(bare)),
        bare,
        web(
          `<figure class="kg-card kg-image-card"><img src="${src}" class="kg-image" alt="" loading="lazy"></figure>`,
        ),
      );
    }
  } finally {
    await reader.dispose();
    await staff.dispose();
    await site.stop();
  }
});

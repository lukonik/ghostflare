import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { publicVideo, withVideoControls } from "../web-video";
import { publicAudio, withAudioControls } from "../web-audio";
import { publicFile, withIconTitle } from "../web-files";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { createResponsiveImage, imageSizeUrl } from "../responsive-fixture";

const documentWith = (...cards: object[]) =>
  JSON.stringify({
    root: {
      type: "root",
      direction: null,
      format: "",
      indent: 0,
      version: 1,
      children: cards.map((card) => ({ version: 1, ...card })),
    },
  });

test.each(["free", "paid"] as const)(
  "A %s-only button can be the entire body of a public post or page",
  (audience) => compareButtonEdit(audience),
);

test("A public post or page can have complementary member and guest buttons", () =>
  compareButtonEdit("complementary"));

test("A public post or page can have shared guest buttons for opposite member segments", () =>
  compareButtonEdit("shared guest"));

test("A hidden web button can be the entire body of a public post or page", () =>
  compareButtonEdit("hidden web"));

test.each([
  { nonMember: true, memberSegment: "status:gold" },
  { nonMember: false, memberSegment: "status:gold" },
  { nonMember: false, memberSegment: "unknown" },
] as const)("A button with an unknown web segment stays hidden on posts and pages (%j)", (web) =>
  compareButtonEdit("hidden web", { web, email: { memberSegment: "status:free,status:-free" } }),
);

test("A missing email object can change who sees a published button", () =>
  withMemberPublication(
    async ({ page, password, read, origin }) => {
      const api = page.request;
      const session = await api.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(session.status()).toBe(201);
      const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key);
      const params = { formats: "lexical,html,plaintext" };
      const everyone = "status:free,status:-free";
      for (const type of ["posts", "pages"]) {
        for (const [index, web] of [
          { nonMember: false, memberSegment: "status:-free" },
          { nonMember: false, memberSegment: "" },
          { nonMember: true, memberSegment: "status:gold" },
          { nonMember: true, memberSegment: everyone },
        ].entries()) {
          // Source can also show excerpts of other published posts.
          const buttonText = `Cabin timetable ${type} ${index}`;
          const buttonUrl = `https://example.test/cabins/${type}/${index}/`;
          const button = { type: "button", buttonText, buttonUrl };
          const markup = `<div class="kg-card kg-button-card kg-align-center"><a href="${buttonUrl}" class="kg-btn kg-btn-accent">${buttonText}</a></div>`;
          const attributed = markup.replace(
            buttonUrl,
            buttonUrl + "?ref=" + new URL(origin).hostname,
          );
          const title = `Cabins ${type} ${index}`;
          const visibility = { web, email: { memberSegment: "status:-free" } };
          const original = documentWith({ ...button, visibility });
          const lexical = documentWith({ ...button, visibility: { web } });
          const created = await api.post(admin + type + "/", {
            params,
            data: { [type]: [{ title, status: "published", lexical: original }] },
          });
          expect(created.status(), title).toBe(201);
          const [initial] = (await created.json())[type];
          const path = admin + type + "/" + initial.id + "/";
          const slug = "/" + initial.slug + "/";
          const query =
            "/ghost/api/content/" + type + "/slug" + slug + "?formats=html,plaintext&key=" + key;
          const paid = web.memberSegment === "status:-free";
          const publicWeb = web.memberSegment === everyone;
          const gated =
            '\n<!--kg-gated-block:begin nonMember:false memberSegment:"status:-free" -->' +
            markup +
            "<!--kg-gated-block:end-->\n";
          function expectedBody(visible: boolean, staff: boolean) {
            if (visible) return { html: staff ? markup : attributed, text: buttonText };
            if (!paid) return { html: null, text: null };
            if (staff) return { html: gated, text: "\n" + buttonText + "\n" };
            return { html: "\n\n", text: "\n\n" };
          }
          function checkBody(row: Record<string, unknown>, visible: boolean, staff: boolean) {
            const { html, text } = expectedBody(visible, staff);
            expect.soft(row.html, title).toBe(html);
            expect.soft(row.excerpt, title).toBe(text);
            if (text === null) expect.soft(row, title).not.toHaveProperty("plaintext");
            else expect.soft(row.plaintext, title).toBe(text);
          }
          async function checkGuest(visible: boolean, edited: boolean) {
            for (const warm of [false, true]) {
              const response = await read(slug);
              expect(response.status).toBe(200);
              if (worker && warm) expect(response.headers.get("x-ghostflare-cache")).toBe("HIT");
              const raw = await response.text();
              expect(raw).toContain(title);
              for (const value of [buttonText, buttonUrl])
                expect.soft(raw.includes(value), title + " " + value).toBe(visible);
              const result = await read(query);
              expect(result.status).toBe(200);
              const [row] = JSON.parse(await result.text())[type];
              if (import.meta.env.MODE === "changed" && edited && warm && type === "pages" && paid)
                row.html = visible ? null : attributed;
              checkBody(row, visible, false);
            }
          }
          expect(JSON.parse(initial.lexical)).toEqual(JSON.parse(original));
          checkBody(initial, publicWeb, true);
          await checkGuest(publicWeb, false);
          const edit = await api.put(path, {
            params,
            data: { [type]: [{ updated_at: initial.updated_at, lexical }] },
          });
          // G03e remains open. Ghost treats incomplete settings as legacy.
          // The Worker refuses edits that would turn a restriction into public access.
          const refused = worker && !publicWeb;
          expect(edit.status(), title).toBe(refused ? 422 : 200);
          const saved = await api.get(path, { params });
          expect(saved.status()).toBe(200);
          const [current] = (await saved.json())[type];
          if (refused) {
            expect((await edit.json()).errors[0].type).toBe("ValidationError");
            expect(current.updated_at).toBe(initial.updated_at);
            expect(current.lexical).toBe(initial.lexical);
          } else {
            const [updated] = (await edit.json())[type];
            expect(JSON.parse(updated.lexical)).toEqual(JSON.parse(lexical));
            expect(current.updated_at).toBe(updated.updated_at);
            expect(current.lexical).toBe(updated.lexical);
            checkBody(updated, true, true);
          }
          expect(current.status).toBe("published");
          checkBody(current, !refused, true);
          await checkGuest(!refused, true);
        }
      }
    },
    { port: 37900, secondReader: true },
  ));

test.each([
  ["emailOnly", { emailOnly: true, segment: "status:free" }],
  ["showOnWeb", { showOnWeb: false, showOnEmail: true, segment: "status:paid" }],
] as const)("A legacy hidden button using %s stays editable on a public post or page", (_, rules) =>
  compareButtonEdit("hidden web", rules),
);

test.each([
  ["free mail", { emailOnly: false, segment: "status:free" }],
  ["paid mail", { showOnWeb: true, showOnEmail: true, segment: "status:paid" }],
  ["no mail", { showOnWeb: true, showOnEmail: false, segment: "status:paid" }],
] as const)("A legacy public button with %s stays editable on a post or page", (_, rules) =>
  compareButtonEdit("public", rules),
);

test.each([
  ["hidden web", { showOnWeb: false, segment: "status:paid" }],
  ["public", { showOnWeb: true, segment: "status:paid" }],
  ["hidden web", { showOnWeb: false }],
  ["public", { showOnWeb: true }],
] as const)(
  "A %s button with an omitted email flag stays editable on posts and pages (%j)",
  (audience, rules) => compareButtonEdit(audience, rules),
);

test.each([
  { showOnEmail: true, segment: "status:paid" },
  { showOnEmail: false, segment: "status:paid" },
  { showOnEmail: true },
  { showOnEmail: false },
] as const)("A button with an omitted web flag stays public on posts and pages (%j)", (rules) =>
  compareButtonEdit("public", rules),
);

test.each([
  {},
  { segment: "" },
  { segment: "status:free" },
  { segment: "status:paid" },
  { segment: "status:-free" },
  { segment: "status:-free+status:-paid" },
  { segment: "status:free,status:-free" },
] as const)("A button with no legacy flags stays public on posts and pages (%j)", (rules) =>
  compareButtonEdit("public", rules),
);

async function compareButtonEdit(
  audience: "free" | "paid" | "complementary" | "shared guest" | "hidden web" | "public",
  rules?:
    | { web: { nonMember: boolean; memberSegment: string }; email: { memberSegment: string } }
    | { emailOnly: boolean; segment: string }
    | { showOnWeb?: boolean; showOnEmail?: boolean; segment?: string },
) {
  const segment = {
    free: "status:free",
    paid: "status:-free",
    complementary: "status:free,status:-free",
    "shared guest": "status:-free",
    "hidden web": "",
    public: "status:free,status:-free",
  }[audience];
  const hidden = audience === "hidden web";
  const unrestricted = audience === "public";
  const shared = audience === "shared guest";
  const paired = audience === "complementary" || shared;
  const secondSegment = shared ? "status:free" : "";
  await withMemberPublication(
    async ({ page, password, read, origin }) => {
      const api = page.request;
      const session = await api.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(session.status()).toBe(201);
      const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key);
      const button = { type: "button", buttonUrl: "https://example.com/sailings" };
      // Change both label and destination so a cached copy cannot pass as a public edit.
      const replacement = {
        type: "button",
        buttonUrl: "https://example.com/boarding",
        buttonText: "Boarding times",
      };
      const legacy = rules && !("web" in rules) ? rules : undefined;
      const visibility =
        rules && "web" in rules
          ? rules
          : {
              web: { nonMember: shared, memberSegment: segment },
              email: { memberSegment: paired ? "status:free" : "status:free,status:-free" },
            };
      const guest = {
        type: "button",
        buttonUrl: "https://example.com/day-pass?ref=port",
        buttonText: "Guest timetable",
        visibility: {
          web: { nonMember: true, memberSegment: secondSegment },
          email: { memberSegment: "status:-free" },
        },
      };
      const lexical = documentWith(
        { ...(unrestricted ? replacement : button), visibility: legacy ?? visibility },
        ...(paired ? [guest] : []),
      );
      const guestHtml =
        '<div class="kg-card kg-button-card kg-align-center"><a href="https://example.com/day-pass?ref=port" class="kg-btn kg-btn-accent">Guest timetable</a></div>';
      const guestBlock = paired
        ? `\n<!--kg-gated-block:begin nonMember:true memberSegment:"${secondSegment}" -->` +
          guestHtml +
          "<!--kg-gated-block:end-->\n"
        : "";
      const label = "Button Title";
      function checkText(row: object, expected: string | null) {
        expect.soft(row).toMatchObject({ excerpt: expected });
        if (expected === null) expect.soft(row).not.toHaveProperty("plaintext");
        else expect.soft(row).toMatchObject({ plaintext: expected });
      }
      const attributed = (url: string) => url + "?ref=" + new URL(origin).hostname;
      const cardHtml = (url: string, text: string) =>
        `<div class="kg-card kg-button-card kg-align-center"><a href="${url}" class="kg-btn kg-btn-accent">${text}</a></div>`;
      function expectedButton(initialHtml: string) {
        if (hidden) return { stored: null, publicText: null, storedHtml: null, publicHtml: null };
        if (unrestricted) {
          const { buttonUrl, buttonText } = replacement;
          return {
            stored: buttonText,
            publicText: buttonText,
            storedHtml: cardHtml(buttonUrl, buttonText),
            publicHtml: cardHtml(attributed(buttonUrl), buttonText),
          };
        }
        const stored = "\n" + label + "\n" + (paired ? "\nGuest timetable\n" : "");
        const firstHtml = shared ? cardHtml(attributed(button.buttonUrl), label) : "";
        return {
          stored,
          publicText: shared ? stored : paired ? "\n\n\nGuest timetable\n" : "\n\n",
          storedHtml:
            `\n<!--kg-gated-block:begin nonMember:${shared} memberSegment:"${segment}" -->` +
            initialHtml +
            "<!--kg-gated-block:end-->\n" +
            guestBlock,
          publicHtml: "\n" + firstHtml + "\n" + (paired ? "\n" + guestHtml + "\n" : ""),
        };
      }
      const params = { formats: "lexical,html,plaintext" };
      for (const type of ["posts", "pages"]) {
        const title = "Departure " + type;
        const created = await api.post(admin + type + "/", {
          params,
          data: { [type]: [{ title, status: "published", lexical: documentWith(button) }] },
        });
        expect(created.status()).toBe(201);
        const [initial] = (await created.json())[type];
        const { stored, publicText, storedHtml, publicHtml } = expectedButton(initial.html);
        const path = admin + type + "/" + initial.id + "/";
        const url = "/ghost/api/content/" + type + "/slug/" + initial.slug + "/?key=" + key;
        const query = url + "&formats=html,plaintext";
        async function checkPublishedButton(beforeEdit: boolean) {
          for (const warm of [false, true]) {
            const response = await read("/" + initial.slug + "/");
            expect(response.status, type).toBe(200);
            if (worker && warm) expect(response.headers.get("x-ghostflare-cache")).toBe("HIT");
            const raw = await response.text();
            expect(raw).toContain(title);
            for (const value of [label, button.buttonUrl])
              expect.soft(raw.includes(value), type + " " + value).toBe(beforeEdit);
            if (unrestricted && publicHtml)
              expect.soft(raw.includes(publicHtml), type + " replacement").toBe(!beforeEdit);
          }
        }
        if (hidden || unrestricted) await checkPublishedButton(true);
        const prior = await read(query);
        expect(prior.status).toBe(200);
        expect(JSON.parse(await prior.text())[type][0]).toMatchObject({
          plaintext: label,
          excerpt: label,
        });
        const edit = await api.put(path, {
          params,
          data: { [type]: [{ updated_at: initial.updated_at, lexical }] },
        });
        expect(edit.status(), type).toBe(200);
        if (hidden || unrestricted) await checkPublishedButton(false);
        const saved = await api.get(path, { params });
        expect(saved.status()).toBe(200);
        for (const response of [edit, saved]) {
          const [post] = (await response.json())[type];
          expect(JSON.parse(post.lexical)).toEqual(JSON.parse(lexical));
          expect.soft(post.html).toBe(storedHtml);
          checkText(post, stored);
        }
        for (const address of [query, url + "&fields=plaintext,excerpt"]) {
          const response = await read(address);
          expect(response.status).toBe(200);
          const [row] = JSON.parse(await response.text())[type];
          if (import.meta.env.MODE === "changed" && type === "pages" && address !== query)
            row.plaintext = label;
          checkText(row, publicText);
          if (address === query)
            expect.soft(row).toMatchObject({
              html: publicHtml,
              access: true,
            });
          else expect.soft(row).not.toHaveProperty("html");
        }
        const custom = "Public ticket information";
        const [current] = (await saved.json())[type];
        if (worker && (shared || hidden || unrestricted)) {
          for (const invalid of [
            { web: visibility.web },
            ...(shared ? [{ web: guest.visibility.web }] : []),
            { web: { ...visibility.web, memberSegment: null }, email: visibility.email },
            ...(legacy
              ? [
                  { ...legacy, segment: "unknown" },
                  "emailOnly" in legacy
                    ? { ...legacy, emailOnly: "true" }
                    : { ...legacy, showOnWeb: "false" },
                  ...("showOnWeb" in legacy && !("showOnEmail" in legacy)
                    ? [{ ...legacy, showOnEmail: "false" }]
                    : []),
                  ...("showOnEmail" in legacy && !("showOnWeb" in legacy)
                    ? [{ ...legacy, showOnEmail: "false" }, { segment: ["status:paid"] }]
                    : []),
                  ...(!("emailOnly" in legacy || "showOnWeb" in legacy || "showOnEmail" in legacy)
                    ? [{ ...legacy, email: { memberSegment: "status:free" } }, { segment: null }]
                    : []),
                ]
              : []),
          ]) {
            const rejected = await api.put(path, {
              data: {
                [type]: [
                  {
                    updated_at: current.updated_at,
                    lexical: documentWith({ ...button, visibility: invalid }),
                  },
                ],
              },
            });
            expect(rejected.status(), type).toBe(422);
            expect((await rejected.json()).errors[0].type).toBe("ValidationError");
            const reopened = await api.get(path, { params });
            expect(reopened.status()).toBe(200);
            const [unchanged] = (await reopened.json())[type];
            expect(unchanged).toMatchObject({
              lexical: current.lexical,
              html: current.html,
              updated_at: current.updated_at,
              status: "published",
            });
            checkText(unchanged, stored);
          }
        }
        const update = await api.put(path, {
          data: { [type]: [{ updated_at: current.updated_at, custom_excerpt: custom }] },
        });
        expect(update.status()).toBe(200);
        for (const fields of ["excerpt", "excerpt,custom_excerpt"]) {
          const response = await read(url + "&fields=" + fields);
          expect(response.status).toBe(200);
          const [row] = JSON.parse(await response.text())[type];
          expect
            .soft(row.excerpt, type + " " + fields)
            .toBe(fields === "excerpt" && !hidden && !unrestricted ? publicText : custom);
        }
      }
    },
    { port: 37900, secondReader: true },
  );
}

function publicCallout() {
  const link = "https://example.test/boarding-slip/";
  const node = {
    type: "callout",
    backgroundColor: "green",
    calloutEmoji: "",
    calloutText: `<strong>Board</strong> at <a href="${link}">Dock nine</a>`,
  };
  return {
    node,
    link,
    html:
      '<div class="kg-card kg-callout-card kg-callout-card-green"><div class="kg-callout-text">' +
      node.calloutText +
      "</div></div>",
    text: "Board at Dock nine",
    tokens: ["Dock nine"],
    invalid: [{ calloutText: '<a href="file:///notes">Notes</a>' }],
  };
}

async function publicImage(page: Page) {
  const file = await createResponsiveImage(page);
  const upload = await page.request.post(admin + "images/upload/", { multipart: { file } });
  expect(upload.status()).toBe(201);
  const src: string = (await upload.json()).images[0].url;
  const link = "https://example.test/harbor-map/";
  const node = {
    type: "image",
    src,
    href: link,
    width: 1800,
    height: 700,
    alt: "Ferry at Pier Nine",
    title: "Sunrise panorama",
    caption: "<strong>Upper deck</strong>",
    cardWidth: "regular",
  };
  const sizes = [600, 1000, 1600];
  const candidates = sizes.map((size) => imageSizeUrl(src, size) + " " + size + "w");
  const srcset = [...candidates, src + " 1800w"].join(", ");
  return {
    node,
    link,
    html:
      `<figure class="kg-card kg-image-card kg-card-hascaption"><a href="${link}">` +
      `<img src="${src}" class="kg-image" alt="${node.alt}" loading="lazy" title="${node.title}" ` +
      `width="1800" height="700" srcset="${srcset}" sizes="(min-width: 720px) 720px">` +
      `</a><figcaption>${node.caption}</figcaption></figure>`,
    // Web text omits the image and caption, even while the card is public.
    text: "",
    tokens: [
      src,
      ...sizes.map((size) => imageSizeUrl(src, size)),
      node.alt,
      node.title,
      "Upper deck",
    ],
    invalid: [
      { src: "file:///photo" },
      { href: "file:///map" },
      { caption: '<a href="file:///notes">Notes</a>' },
    ],
  };
}

test.each([
  ["members", "callout", "posts"],
  ["members", "callout", "pages"],
  ["members", "image", "posts"],
  ["members", "image", "pages"],
  ["paid", "file", "posts"],
  ["paid", "file", "pages"],
  ["paid", "audio", "posts"],
  ["paid", "audio", "pages"],
  ["paid", "video", "posts"],
  ["paid", "video", "pages"],
] as const)("A %s-only %s replaces the public one on %s", (audience, card, type) =>
  withMemberPublication(
    async ({ page, password, read, origin }) => {
      const api = page.request;
      const login = await api.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(login.status()).toBe(201);
      const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key);
      const params = { formats: "lexical,html,plaintext" };
      const title = "Boarding " + type;
      const prepare = {
        file: publicFile,
        audio: publicAudio,
        video: publicVideo,
        image: publicImage,
        callout: publicCallout,
      };
      const { node, html, text, link, tokens, invalid } = await prepare[card](page, origin);
      function checkText(row: object, value: string) {
        expect.soft(row).toMatchObject({ excerpt: value || null });
        if (value) expect.soft(row).toMatchObject({ plaintext: value });
        else expect.soft(row).not.toHaveProperty("plaintext");
      }
      const create = await api.post(admin + type + "/", {
        params,
        data: { [type]: [{ title, status: "published", lexical: documentWith(node) }] },
      });
      expect(create.status()).toBe(201);
      const [initial] = (await create.json())[type];
      const initialHtml: string = initial.html;
      if (card === "video") expect(withVideoControls(initialHtml)).toBe(html);
      else if (card === "audio") expect(withAudioControls(initialHtml)).toBe(html);
      else expect(card === "file" ? withIconTitle(initialHtml) : initialHtml).toBe(html);
      checkText(initial, text);
      const publicHtml =
        card === "file" || card === "audio" || card === "video"
          ? initialHtml
          : html.replace(link, link + "?ref=" + new URL(origin).hostname);
      const path = admin + type + "/" + initial.id + "/";
      const slug = "/" + initial.slug + "/";
      const keyed = "/ghost/api/content/" + type + "/slug" + slug + "?key=" + key;
      const query = keyed + "&formats=html,plaintext";
      const projection = keyed + "&fields=plaintext,excerpt";
      async function checkPublic(visible: boolean) {
        for (const address of [slug, query, projection]) {
          for (const warm of [false, true]) {
            const result = await read(address);
            expect(result.status).toBe(200);
            if (worker && warm) expect(result.headers.get("x-ghostflare-cache")).toBe("HIT");
            const raw = await result.text();
            for (const token of tokens)
              expect(raw.includes(token), token).toBe(
                visible && (address !== projection || (!!text && card !== "video")),
              );
            expect(raw.includes(link)).toBe(visible && address !== projection);
            if ("thumbnailSrc" in node)
              expect(raw.includes(node.thumbnailSrc)).toBe(visible && address !== projection);
            expect(raw.includes("kg-gated-block")).toBe(false);
            if (address === slug) {
              expect(raw).toContain(title);
              continue;
            }
            const [row] = JSON.parse(raw)[type];
            if (import.meta.env.MODE === "changed" && !visible && address === projection)
              row.excerpt = text || "Upper deck";
            const expected = visible ? text : "\n\n";
            checkText(row, expected);
            if (address === projection) expect(row).not.toHaveProperty("html");
            else
              expect(row).toMatchObject({
                access: true,
                html: visible ? publicHtml : "\n\n",
              });
          }
        }
      }
      await checkPublic(true);
      const web = {
        nonMember: false,
        memberSegment: audience === "paid" ? "status:-free" : "status:free,status:-free",
      };
      const email = {
        memberSegment:
          card === "audio" || card === "video" ? "status:free,status:-free" : "status:free",
      };
      const lexical = documentWith({ ...node, visibility: { web, email } });
      const edit = (updated_at: string, lexical: string) =>
        api.put(path, { params, data: { [type]: [{ updated_at, lexical }] } });
      const saved = await edit(initial.updated_at, lexical);
      expect(saved.status()).toBe(200);
      const [current] = (await saved.json())[type];
      expect(JSON.parse(current.lexical)).toEqual(JSON.parse(lexical));
      expect(current).toMatchObject({
        status: "published",
        html:
          `\n<!--kg-gated-block:begin nonMember:false memberSegment:"${web.memberSegment}" -->` +
          initialHtml +
          "<!--kg-gated-block:end-->\n",
        plaintext: "\n" + text + "\n",
        excerpt: "\n" + text + "\n",
      });
      async function checkRevision() {
        const result = await api.get(path, { params });
        expect(result.status()).toBe(200);
        const [row] = (await result.json())[type];
        for (const field of ["updated_at", "lexical", "status", "html", "plaintext", "excerpt"])
          expect(row[field], field).toBe(current[field]);
      }
      await checkRevision();
      await checkPublic(false);
      if (worker) {
        for (const change of [
          { visibility: { web } },
          { visibility: { web: { ...web, memberSegment: "unknown" }, email } },
          ...invalid.map((fields) => ({
            visibility: { web: { ...web, memberSegment: "" }, email },
            ...fields,
          })),
        ]) {
          const rejected = await edit(current.updated_at, documentWith({ ...node, ...change }));
          expect(rejected.status()).toBe(422);
          expect((await rejected.json()).errors[0].type).toBe("ValidationError");
          await checkRevision();
        }
      }
    },
    { port: 37900, secondReader: true },
  ),
);

// Adapted from kg-default-nodes/test/renderers. Check the saved representation
// separately from what the renderer omits, unwraps or escapes for web readers.
test("Card defaults, empty output and failed edits preserve the saved document", async () => {
  await withMemberPublication(
    async ({ page, password, read, origin }) => {
      const api = page.request;
      expect(
        (
          await api.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key, "Missing publication key");
      const link = "https://example.com/sailings";
      const cards = [
        { type: "button", buttonText: "No destination", buttonUrl: "" },
        { type: "codeblock", code: "  ", caption: "No sample" },
        { type: "codeblock", code: 'if (tide < 3 && port > 2) return "Wait";' },
        { type: "horizontalrule" },
        {
          type: "callout",
          calloutEmoji: "",
          backgroundColor: "rgba(124, 139, 154, 0.13)",
          calloutText:
            '<p dir="ltr"><span>Last </span><strong class="italic line-through">ferry</strong><br><a href="' +
            link +
            '" rel="noopener">Details</a></p>',
        },
        { type: "button", buttonUrl: link, buttonText: "" },
      ];
      const html =
        '<pre><code>if (tide &lt; 3 &amp;&amp; port &gt; 2) return "Wait";</code></pre><hr>' +
        '<div class="kg-card kg-callout-card kg-callout-card-white"><div class="kg-callout-text">' +
        'Last <strong class="italic line-through">ferry</strong><br><a href="' +
        link +
        '" rel="noopener">Details</a></div></div>' +
        '<div class="kg-card kg-button-card kg-align-center"><a href="' +
        link +
        '" class="kg-btn kg-btn-accent">Button Title</a></div>';
      const lexical = documentWith(...cards);
      const publicHtml = html.replaceAll(link, link + "?ref=" + new URL(origin).hostname);
      const posts = admin + "posts/";
      const formats = "?formats=lexical,html";
      const create = await api.post(posts + formats, {
        data: { posts: [{ title: "Departure board", status: "published", lexical }] },
      });
      expect(create.status()).toBe(201);
      const [saved] = (await create.json()).posts;
      expect(saved.html).toBe(html);
      expect(JSON.parse(saved.lexical)).toEqual(JSON.parse(lexical));
      const path = posts + saved.id + "/" + formats;
      const updated_at = saved.updated_at;
      const edit = (fields: object) =>
        api.put(path, { data: { posts: [{ updated_at, ...fields }] } });
      const paths = [
        "/" + saved.slug + "/",
        "/ghost/api/content/posts/slug/" + saved.slug + "/?key=" + key,
      ];
      async function checkReaders(visible: boolean) {
        for (const warm of [false, true]) {
          for (const [index, path] of paths.entries()) {
            const response = await read(path);
            expect(response.status).toBe(200);
            if (worker)
              expect(response.headers.get("x-ghostflare-cache")).toBe(warm ? "HIT" : "MISS");
            const raw = await response.text();
            if (visible) {
              if (index === 0) expect(raw.includes(publicHtml)).toBe(true);
              else expect(JSON.parse(raw).posts[0].html).toBe(publicHtml);
            } else {
              for (const value of [link, "tide", "ferry"])
                expect(raw.includes(value), value).toBe(false);
            }
          }
        }
      }
      await checkReaders(true);
      const addresses = [
        origin + "/routes/",
        "https://example.com/?ref=already",
        "https://example.com/?source=board",
        "https://example.com/?utm_source=ferry",
        "https://notes.substack.com/p/article",
        "https://example.com/?ports=[1/2]#map",
        "https://example.com/?boat=1&copy-id=10",
      ];
      const samples = await api.post(posts + formats, {
        data: {
          posts: [
            {
              title: "Harbor links",
              status: "published",
              lexical: documentWith(
                ...addresses.map((buttonUrl, i) => ({
                  type: "button",
                  buttonUrl,
                  buttonText: "Link " + i,
                })),
              ),
            },
          ],
        },
      });
      expect(samples.status()).toBe(201);
      const [sample] = (await samples.json()).posts;
      const publicLinks = await read(
        "/ghost/api/content/posts/slug/" + sample.slug + "/?key=" + key + "&formats=html,plaintext",
      );
      const [links] = JSON.parse(await publicLinks.text()).posts;
      const ref = new URL(origin).hostname;
      // Parse the links as a browser would. Ghost's literal separator before
      // copy-id is read as the legacy &copy entity. Keep the real key on the Worker.
      const destinations = await page.evaluate((html: string) => {
        const doc = new DOMParser().parseFromString(html, "text/html");
        return Array.from(doc.links, (link) => link.getAttribute("href"));
      }, links.html);
      expect(destinations).toEqual([
        ...addresses.slice(0, -2),
        "https://example.com/?ports=[1/2]&ref=" + ref + "#map",
        "https://example.com/?boat=1" + (worker ? "&copy-id" : "©-id") + "=10&ref=" + ref,
      ]);
      // Adjacent buttons have no separator in Ghost's plain text representation.
      const labels = addresses.map((_, i) => "Link " + i).join("");
      expect([links.plaintext, links.excerpt]).toEqual([labels, labels]);
      const unknown = { type: "unknown-card", label: "Beyond the harbor" };
      const rejected: Array<{ type: string } & Record<string, unknown>> = [];
      if (worker) {
        // Do not persist markup or audience rules the Worker cannot render safely.
        rejected.push(
          unknown,
          { type: "toggle", heading: "Unported", content: "Keep me" },
          { type: "button", buttonUrl: "javascript:invalid" },
          { type: "callout", calloutText: '<a href="java&#x73;cript:invalid">Bad</a>' },
          { type: "codeblock", code: "sample", caption: '<img src="x" onerror="invalid">' },
          { type: "callout", calloutText: "Hidden", visibility: { emailOnly: true } },
          {
            type: "button",
            buttonUrl: link,
            visibility: {
              web: { nonMember: false, memberSegment: ["unknown"] },
              email: { memberSegment: "status:free,status:-free" },
            },
          },
          ...["status:free", "status:-free", "status:free,status:-free", ""].map(
            (memberSegment) => ({
              type: "button",
              buttonUrl: link,
              visibility: { web: { nonMember: memberSegment === "", memberSegment } },
            }),
          ),
        );
      }
      for (const card of rejected) {
        const result = await edit({ lexical: documentWith(...cards, card) });
        expect(result.status(), card.type).toBe(422);
        expect((await result.json()).errors[0].type).toBe("ValidationError");
      }
      const [unchanged] = (await (await api.get(path)).json()).posts;
      expect(unchanged).toMatchObject({ lexical: saved.lexical, html, updated_at });
      const restrict = await edit({ visibility: "members" });
      expect(restrict.status()).toBe(200);
      expect((await restrict.json()).posts[0].lexical).toBe(saved.lexical);
      await checkReaders(false);
      if (!worker) {
        const [current] = (await (await api.get(path)).json()).posts;
        const result = await edit({
          updated_at: current.updated_at,
          lexical: documentWith(...cards, unknown),
        });
        expect(result.status()).toBe(200);
        const [post] = (await result.json()).posts;
        expect(JSON.parse(post.lexical).root.children.at(-1)).toMatchObject(unknown);
        expect(post.html).toBe(html);
      }
    },
    { port: 2398, secondReader: true },
  );
});

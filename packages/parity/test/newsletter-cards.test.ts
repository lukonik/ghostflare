import type { APIResponse, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const postsPath = admin + "posts/";
const title = "Evening sailings";
const publicText = "Boarding opens at dusk.";
const publicHtml = `<p>${publicText}</p>`;
const salutation = "Harbor dispatch for";
const linkText = "Open the sailing chart";
const linkUrl = "https://example.test/sailings?boat=night&stop=2#pier";

// @tryghost/kg-default-nodes exports both cards only for target: email. The
// renderer then filters the CTA's data-gh-segment before generating plaintext.
const emailCard = {
  type: "email",
  version: 1,
  html: `<p>${salutation} <code><span>{first_name}</span></code>. Plan: {status}. <a href="${linkUrl.replace("&", "&amp;")}"><strong>${linkText}</strong></a>.</p>`,
};

const callsToAction = [
  {
    status: "free",
    marker: "Walk-up passes open tomorrow.",
    node: {
      type: "email-cta",
      version: 1,
      segment: "status:free",
      html: "<p>Walk-up passes open tomorrow.</p>",
      alignment: "center",
      buttonText: "Reserve a walk-up pass",
      buttonUrl: "https://example.test/walk-up?route=harbor#booking",
      showButton: true,
      showDividers: true,
    },
  },
  {
    status: "paid",
    marker: "Reserved seats are available now.",
    node: {
      type: "email-cta",
      version: 1,
      segment: "status:-free",
      html: "<p>Reserved seats are available now.</p>",
      alignment: "left",
      buttonText: "Pick your reserved seat",
      buttonUrl: "https://example.test/reserved?route=harbor#seats",
      showButton: true,
      showDividers: false,
    },
  },
] as const;

const emailOnly = [
  salutation,
  "{first_name}",
  linkText,
  "https://example.test/sailings",
  ...callsToAction.flatMap(({ marker, node }) => [marker, node.buttonText, node.buttonUrl]),
];

interface Post {
  id: string;
  uuid: string;
  slug: string;
  status: string;
  updated_at: string;
  html: string;
  lexical: string;
  email: unknown;
}

async function postResponse(response: APIResponse, status: number, action: string) {
  expect(response.status(), action).toBe(status);
  const { posts }: { posts: Post[] } = await response.json();
  expect(posts).toHaveLength(1);
  return posts[0];
}

function checkWebBody(html: string, surface: string) {
  expect(html.includes(publicHtml), `${surface} includes the public paragraph`).toBe(true);
  for (const marker of emailOnly) {
    expect(html.includes(marker), `${surface} omits ${marker}`).toBe(false);
  }
}

async function checkEmailCards(page: Page, path: string) {
  for (const visible of callsToAction) {
    const hidden = callsToAction.find(({ status }) => status !== visible.status);
    assert(hidden);
    const response = await page.request.get(path, { params: { member_status: visible.status } });
    expect(response.status(), `Email preview for ${visible.status}`).toBe(200);
    const { email_previews } = await response.json();
    expect(email_previews).toHaveLength(1);
    const [preview] = email_previews;
    expect(preview.subject).toBe(title);

    const html =
      changed && visible.status === "free" ? preview.html + hidden.node.html : preview.html;
    for (const [kind, body] of [
      ["HTML", html],
      ["plaintext", preview.plaintext],
    ]) {
      expect(
        body.includes(visible.marker),
        `${visible.status} ${kind} includes the matching CTA`,
      ).toBe(true);
      expect(
        body.includes(visible.node.buttonText),
        `${visible.status} ${kind} includes its button`,
      ).toBe(true);
      expect(body.includes(hidden.marker), `${visible.status} ${kind} omits the other CTA`).toBe(
        false,
      );
      expect(
        body.includes(hidden.node.buttonUrl) || body.includes(hidden.node.buttonText),
        `${visible.status} ${kind} omits the other button`,
      ).toBe(false);
      expect(body.includes("{first_name}"), `${kind} resolves the example member's token`).toBe(
        false,
      );
    }

    // Parse the response without navigating or executing its contents.
    const projection = await page.evaluate(
      ({ html, linkText, buttonText }) => {
        const document = new DOMParser().parseFromString(html, "text/html");
        const links = [...document.querySelectorAll("a")];
        const link = links.find(({ textContent }) => textContent?.trim() === linkText);
        const button = links.find(({ textContent }) => textContent?.trim() === buttonText);
        return {
          body: document.body.textContent,
          boldLink: link?.querySelector("strong")?.textContent,
          href: link?.getAttribute("href"),
          buttonHref: button?.getAttribute("href"),
          wrapper: document.querySelectorAll("[data-gh-segment]").length,
          helperCode: [...document.querySelectorAll("code")].some(({ textContent }) =>
            textContent?.includes("Jamie"),
          ),
        };
      },
      { html, linkText, buttonText: visible.node.buttonText },
    );
    const greeting = `${salutation} Jamie. Plan: ${visible.status}.`;
    expect(projection.body).toContain(greeting);
    expect(projection).toMatchObject({
      boldLink: linkText,
      href: linkUrl,
      buttonHref: visible.node.buttonUrl,
      wrapper: 0,
      helperCode: false,
    });
    expect(preview.plaintext).toContain(greeting);
    expect(preview.plaintext).toContain(`${linkText} [${linkUrl}]`);
    expect(preview.plaintext).toContain(`${visible.node.buttonText} [${visible.node.buttonUrl}]`);
  }
}

test("Koenig email and CTA cards render by newsletter audience and stay hidden on the web", async () => {
  await withMemberPublication(
    async ({ page, openViewer, password, mailUrl }) => {
      const staff = page.request;
      expect(
        (
          await staff.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      const mailBefore = await (await fetch(mailUrl)).json();
      const { root } = JSON.parse(content(publicText).lexical);
      root.children.push(emailCard, ...callsToAction.map(({ node }) => node));
      const lexical = { root };
      const formats = "?formats=html,lexical";
      const draft = await postResponse(
        await staff.post(postsPath + formats, {
          data: { posts: [{ title, lexical: JSON.stringify(lexical) }] },
        }),
        201,
        "Save a draft with both email-only card types",
      );
      expect(draft.status).toBe("draft");
      expect(draft.html).toBe(publicHtml);
      expect(JSON.parse(draft.lexical)).toEqual(lexical);

      const postPath = postsPath + draft.id + "/" + formats;
      await page.route("https://fonts.bunny.net/css?**", (route) =>
        route.fulfill({ contentType: "text/css", body: "" }),
      );
      await page.goto(`/ghost/#/editor/post/${draft.id}`);
      const editor = page.getByTestId("editor-body");
      await editor
        .locator('[data-kg-card="email"]')
        .getByText(salutation, { exact: false })
        .waitFor();
      const ctaCards = editor.locator('[data-kg-card="email-cta"]');
      for (const { marker } of callsToAction)
        await ctaCards.getByText(marker, { exact: true }).waitFor();
      const reopened = await postResponse(
        await staff.get(postPath),
        200,
        "Read the Koenig draft again",
      );
      expect(reopened.html).toBe(publicHtml);
      expect(JSON.parse(reopened.lexical)).toEqual(lexical);

      const reader = await openViewer();
      const webPreview = await reader.request.get(`/p/${draft.uuid}/`);
      expect(webPreview.status()).toBe(200);
      checkWebBody(await webPreview.text(), "UUID web preview");
      expect((await reader.request.get(`/${draft.slug}/`)).status()).toBe(404);
      await checkEmailCards(page, `${admin}email_previews/posts/${draft.id}/`);

      const published = await postResponse(
        await staff.put(postPath, {
          data: { posts: [{ updated_at: reopened.updated_at, status: "published" }] },
        }),
        200,
        "Publish to the web",
      );
      expect(published).toMatchObject({ status: "published", html: publicHtml, email: null });
      expect(JSON.parse(published.lexical)).toEqual(lexical);
      const article = await reader.request.get(`/${draft.slug}/`);
      expect(article.status()).toBe(200);
      checkWebBody(await article.text(), "Public article");

      const homepage = await reader.request.get("/");
      expect(homepage.status()).toBe(200);
      const key = (await homepage.text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key, "Find the disposable publication's Content API key");
      const keyed = await reader.request.get(`/ghost/api/content/posts/slug/${draft.slug}/`, {
        params: { key },
      });
      expect(keyed.status()).toBe(200);
      const {
        posts: [contentPost],
      } = await keyed.json();
      expect(contentPost.html).toBe(publicHtml);
      for (const marker of emailOnly) expect((await keyed.text()).includes(marker)).toBe(false);
      if (worker) {
        const saveCard = (html: string) =>
          staff.post(postsPath, {
            data: {
              posts: [
                {
                  title: "Check newsletter links",
                  lexical: JSON.stringify({
                    root: { ...root, children: [{ ...callsToAction[1].node, html }] },
                  }),
                },
              ],
            },
          });
        expect((await saveCard("é".repeat(1_000_000))).status()).toBe(422);
        const invalid = await postResponse(
          await saveCard('<a href="https://{name}.example.test/path">Private link</a>'),
          201,
          "Save before personalizing the URL",
        );
        const path = admin + "email_previews/posts/" + invalid.id + "/";
        expect((await staff.get(path + "?member_status=free")).status()).toBe(200);
        const failed = await staff.get(path + "?member_status=paid");
        expect(failed.status()).toBe(422);
        expect((await failed.json()).errors[0].type).toBe("ValidationError");
        expect(await failed.text()).not.toContain("Jamie");
      }
      expect((await (await fetch(mailUrl)).json()).length).toBe(mailBefore.length);
    },
    { port: 2520 },
  );
});

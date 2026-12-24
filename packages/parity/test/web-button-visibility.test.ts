import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, followLink, requestLink, withMemberPublication, worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const formats = "lexical,html,plaintext";
const title = "Market day on the pier";
const lead = "The terminal opens at sunrise.";
const end = "The ferry departs at noon.";
const timetable = { label: "Turquoise timetable", path: "lagoon-offer" };
const invitation = { label: "Coral invitation", path: "harbor-welcome" };
const members = "status:free,status:-free";
type Audience = "anonymous" | "free" | "paid";

test.each(["free", "paid"] as const)(
  "A public article shows its %s-only web button as reader grants change",
  compareWebButton,
);

test("A public article shows complementary member and guest buttons", () =>
  compareWebButton("complementary"));

function webButton(
  link: typeof timetable,
  nonMember: boolean,
  memberSegment: string,
  emailSegment: string,
) {
  const url = `https://example.test/${link.path}/`;
  const marker = `<!--kg-gated-block:begin nonMember:${nonMember} memberSegment:"${memberSegment}" -->`;
  const card = `<div class="kg-card kg-button-card kg-align-center"><a href="${url}" class="kg-btn kg-btn-accent">${link.label}</a></div>`;
  return {
    ...link,
    url,
    html: `\n${marker}${card}<!--kg-gated-block:end-->\n`,
    card,
    node: {
      type: "button",
      version: 1,
      alignment: "center",
      buttonText: link.label,
      buttonUrl: url,
      visibility: {
        web: { nonMember, memberSegment },
        email: { memberSegment: emailSegment },
      },
    },
  };
}

async function compareWebButton(cardAudience: "free" | "paid" | "complementary") {
  const pair = cardAudience === "complementary";
  const directory = cardAudience === "free" ? "web-button" : "web-button-" + cardAudience;
  const primary =
    cardAudience === "free"
      ? webButton(timetable, false, "status:free", members)
      : webButton(timetable, false, pair ? members : "status:-free", "status:free");
  const guest = webButton(invitation, true, "", "status:-free");
  const buttons = pair ? [primary, guest] : [primary];
  const paragraph = (text: string) => JSON.parse(content(text).lexical).root.children[0];
  const children = [paragraph(lead), ...buttons.map((button) => button.node), paragraph(end)];
  const lexical = JSON.stringify({ root: { type: "root", version: 1, children } });
  const html = `<p>${lead}</p>${buttons.map((button) => button.html).join("")}<p>${end}</p>`;
  // Each block retains its surrounding newlines even when the link disappears.
  // Adjacent saved buttons have just two line breaks between their labels.
  const labels = buttons.map((button) => button.label).join("\n\n");
  const storedText = [lead, labels, end].join("\n\n\n");
  const publicText = pair ? `${lead}\n\n\n\n\n${guest.label}\n\n\n${end}` : `${lead}\n\n\n\n${end}`;
  const memberText = pair ? `${lead}\n\n\n${primary.label}\n\n\n\n\n${end}` : storedText;

  function checkButtons(raw: string, visible: typeof primary | undefined, surface: string) {
    for (const button of buttons) {
      for (const needle of [button.label.split(" ")[0], button.path]) {
        expect.soft(raw.includes(needle), surface + " " + needle).toBe(button === visible);
      }
    }
    expect.soft(raw.includes("kg-gated-block"), surface + " marker").toBe(false);
  }

  function visibleTo(status: Audience) {
    if (pair) return status === "anonymous" ? guest : primary;
    return status === cardAudience ? primary : undefined;
  }

  await withMemberPublication(
    async ({ page, password, openViewer, mailUrl, read, origin }) => {
      const staff = page.request;
      const session = await staff.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(session.status()).toBe(201);
      const {
        posts: [draft],
      } = await checkedAdminJson<{ posts: AdminPost[] }>(
        "Save " + cardAudience + " web buttons",
        201,
        () =>
          staff.post(admin + "posts/", {
            params: { formats },
            data: { posts: [{ title, lexical }] },
          }),
      );
      const path = admin + "posts/" + draft.id + "/";
      async function verify(post: AdminPost, status: string) {
        const {
          posts: [saved],
        } = await checkedAdminJson<{ posts: AdminPost[] }>("Reopen post", 200, () =>
          staff.get(path, { params: { formats } }),
        );
        for (const row of [post, saved]) {
          expect.soft(JSON.parse(row.lexical ?? "").root.children).toEqual(children);
          expect.soft(row).toMatchObject({
            id: draft.id,
            status,
            visibility: "public",
            html,
            plaintext: storedText,
            excerpt: storedText,
          });
        }
      }
      await verify(draft, "draft");
      const reader = await openViewer();
      const slug = "/" + draft.slug + "/";
      const key = (await (await reader.request.get("/")).text()).match(
        /data-key="([a-f0-9]+)"/,
      )?.[1];
      assert(key);
      const api = "/ghost/api/content/posts/";
      const bySlug =
        api + "slug" + slug + "?" + new URLSearchParams({ key, formats: "html,plaintext" });
      const browse = api + "?" + new URLSearchParams({ key, fields: "slug,plaintext,excerpt" });
      const search = "/ghost/api/content/search-index/posts/?key=" + key;
      const attributed = (url: string) => url + "?ref=" + new URL(origin).hostname;
      const publicHtml = pair
        ? `<p>${lead}</p>\n\n\n${guest.card.replace(guest.url, attributed(guest.url))}\n<p>${end}</p>`
        : `<p>${lead}</p>\n\n<p>${end}</p>`;
      async function article(viewer: Page, address: string, status: Audience, audience: string) {
        const visible = visibleTo(status);
        const response = await viewer.goto(address, { waitUntil: "domcontentloaded" });
        assert(response);
        expect(response.status(), audience).toBe(200);
        checkButtons(await response.text(), visible, audience);
        checkButtons(await viewer.content(), visible, audience + " DOM");
        const metadata = viewer.locator('meta[property="og:description"]');
        const schema = viewer.locator('script[type="application/ld+json"]');
        if (address !== slug && worker) {
          // Draft previews on the Worker currently omit structured data.
          expect.soft(await metadata.count(), audience).toBe(0);
          expect.soft(await schema.count(), audience).toBe(0);
        } else {
          const excerpt = visible === primary ? memberText : publicText;
          const description = await metadata.getAttribute("content");
          expect.soft(description, audience + " metadata").toBe(excerpt);
          const article = JSON.parse((await schema.textContent())!);
          expect
            .soft(article, audience)
            .toMatchObject({ "@type": "Article", description: excerpt });
        }
        const body = viewer.locator(".gh-content");
        expect(await body.locator(".gh-post-upgrade-cta").count(), audience).toBe(0);
        for (const text of [lead, end])
          expect(await body.getByText(text, { exact: true }).isVisible(), audience).toBe(true);
        for (const button of buttons) {
          const link = body.getByRole("link", { name: button.label, exact: true });
          const count = await link.count();
          expect.soft(count, audience + " " + button.label).toBe(visible === button ? 1 : 0);
          if (visible === button && count) {
            expect.soft(await link.isVisible(), audience).toBe(true);
            expect.soft(await link.getAttribute("href"), audience).toBe(attributed(button.url));
          }
        }
        if (!changed && address === slug) {
          await body.screenshot({
            path: `test-results/${directory}/${worker ? "worker" : "ghost"}-${audience}.png`,
          });
        }
      }
      const preview = "/p/" + draft.uuid + "/?member_status=";
      for (const status of ["anonymous", "free", "paid"] as const) {
        await article(reader, preview + status, status, "Draft " + status);
      }
      const {
        posts: [live],
      } = await checkedAdminJson<{ posts: AdminPost[] }>("Publish button", 200, () =>
        staff.put(path, {
          params: { formats },
          data: { posts: [{ updated_at: draft.updated_at, status: "published" }] },
        }),
      );
      await verify(live, "published");

      function checkApi(raw: string, address: string) {
        const row = JSON.parse(raw).posts.find(
          (post: { slug: string }) => post.slug === draft.slug,
        );
        assert(row, "Published article in keyed reader output");
        if (changed && address === browse) row.excerpt += primary.label;
        // G06b remains open. The pinned search index includes the label of a
        // hidden button. Require the Worker to omit it while a decision is pending.
        if (address === search && !worker) {
          for (const button of buttons) expect.soft(raw).not.toContain(button.path);
          expect.soft(row).toMatchObject({ slug: draft.slug, excerpt: storedText });
          return;
        }
        expect
          .soft(row, "Projected excerpt")
          .toMatchObject({ slug: draft.slug, excerpt: publicText });
        if (address === bySlug) {
          expect.soft(row).toMatchObject({
            access: true,
            html: publicHtml,
            plaintext: publicText,
          });
        } else if (address === browse) {
          expect
            .soft(row)
            .toEqual({ slug: draft.slug, plaintext: publicText, excerpt: publicText });
        }
      }
      function publicOutput(raw: string, address: string, surface: string) {
        if (address === "/" || address === browse || address === search) {
          // Excerpts include a visible label without its destination.
          expect.soft(raw, surface).not.toContain("kg-gated-block");
          for (const button of buttons) expect.soft(raw, surface).not.toContain(button.path);
          if (address === search && !worker) return;
          expect.soft(raw, surface).not.toContain(primary.label.split(" ")[0]);
          if (pair) expect.soft(raw, surface).toContain(guest.label);
        } else {
          checkButtons(raw, visibleTo("anonymous"), surface);
        }
      }
      async function anonymous() {
        for (const address of ["/", slug, "/rss/", bySlug, browse, search]) {
          for (const warm of [false, true]) {
            const result = await read(address);
            expect(result.status).toBe(200);
            if (worker && warm) expect(result.headers.get("x-ghostflare-cache")).toBe("HIT");
            const raw = await result.text();
            publicOutput(raw, address, "Public " + address.split("?")[0]);
            if (address === "/rss/" && pair) {
              const links = await reader.evaluate(
                ({ raw, title }) => {
                  const parser = new DOMParser();
                  const feed = parser.parseFromString(raw, "application/xml");
                  const item = Array.from(feed.querySelectorAll("item")).find(
                    (row) => row.querySelector("title")?.textContent === title,
                  );
                  const body = item?.getElementsByTagName("content:encoded")[0]?.textContent;
                  const article = parser.parseFromString(body ?? "", "text/html");
                  return Array.from(article.links, (link) => [
                    link.textContent,
                    link.getAttribute("href"),
                  ]);
                },
                { raw, title },
              );
              expect
                .soft(links, "Guest feed button")
                .toEqual([[guest.label, attributed(guest.url)]]);
            }
            if (address.startsWith("/ghost/")) checkApi(raw, address);
            else {
              expect(raw).toContain(title);
              expect(raw).toContain(lead);
            }
          }
        }
      }
      await anonymous();
      async function signIn(email: string, count: number) {
        const {
          members: [member],
        } = await checkedAdminJson<{ members: { id: string }[] }>("Free reader", 201, () =>
          staff.post(admin + "members/", { data: { members: [{ email, newsletters: [] }] } }),
        );
        const viewer = await openViewer();
        await viewer.goto("/");
        await requestLink(viewer, "signin", email);
        await followLink(viewer, mailUrl, "signin", count, email);
        return {
          id: member.id,
          page: viewer,
          async check(paid: boolean, role: string) {
            const account = await viewer.request.get("/members/api/member/");
            expect(account.status()).toBe(200);
            expect(await account.json()).toMatchObject({
              email,
              paid,
              status: paid ? "comped" : "free",
            });
            await article(viewer, slug, paid ? "paid" : "free", role);
          },
        };
      }
      const email = "pier@example.test";
      const member = await signIn(email, 1);
      const other = await signIn("quay@example.test", 2);
      const tier = { name: "Pier", monthly_price: 800, yearly_price: 8000, currency: "usd" };
      const { tiers } = await checkedAdminJson<{ tiers: { id: string }[] }>(
        "Create tier",
        201,
        () => staff.post(admin + "tiers/", { data: { tiers: [tier] } }),
      );
      await member.check(false, "Free");
      await other.check(false, "Second free");
      for (const grant of [true, false]) {
        const result = await checkedAdminJson<{ members: { status: string }[] }>(
          "Change access",
          200,
          () =>
            staff.put(admin + "members/" + member.id + "/", {
              data: { members: [{ email, tiers: grant ? [{ id: tiers[0].id }] : [] }] },
            }),
        );
        expect(result.members[0].status).toBe(grant ? "comped" : "free");
        await member.check(grant, grant ? "Comped" : "Free again");
        await other.check(false, grant ? "Second during grant" : "Second after revocation");
        await article(reader, slug, "anonymous", "Anonymous");
        for (const address of [bySlug, browse, search]) {
          const result = await member.page.request.get(address);
          expect(result.status()).toBe(200);
          const raw = await result.text();
          publicOutput(raw, address, "Keyed read with cookie " + address.split("?")[0]);
          checkApi(raw, address);
        }
        await anonymous();
      }
    },
    { port: 37800, secondReader: true, complimentaryTiers: true, useStructuredData: true },
  );
}

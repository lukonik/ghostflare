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
const label = "Turquoise timetable";
const pathSegment = "lagoon-offer";
const url = `https://example.test/${pathSegment}/`;

test.each(["free", "paid"] as const)(
  "A public article shows its %s-only web button as reader grants change",
  compareWebButton,
);

async function compareWebButton(cardAudience: "free" | "paid") {
  const segment = cardAudience === "free" ? "status:free" : "status:-free";
  const directory = cardAudience === "paid" ? "web-button-paid" : "web-button";
  const button = {
    type: "button",
    version: 1,
    alignment: "center",
    buttonText: label,
    buttonUrl: url,
    visibility: {
      web: { nonMember: false, memberSegment: segment },
      email: {
        memberSegment: cardAudience === "paid" ? "status:free" : "status:free,status:-free",
      },
    },
  };
  const paragraph = (text: string) => JSON.parse(content(text).lexical).root.children[0];
  const children = [paragraph(lead), button, paragraph(end)];
  const lexical = JSON.stringify({ root: { type: "root", version: 1, children } });
  const marker = `<!--kg-gated-block:begin nonMember:false memberSegment:"${segment}" -->`;
  const card = `<div class="kg-card kg-button-card kg-align-center"><a href="${url}" class="kg-btn kg-btn-accent">${label}</a></div>`;
  const html = `<p>${lead}</p>\n${marker}${card}<!--kg-gated-block:end-->\n<p>${end}</p>`;
  const visibleText = [lead, label, end].join("\n\n\n");
  const publicText = [lead, end].join("\n\n\n\n");

  function checkButton(raw: string, visible: boolean, surface: string) {
    for (const needle of [label.split(" ")[0], pathSegment]) {
      expect.soft(raw.includes(needle), surface + " " + needle).toBe(visible);
    }
    expect.soft(raw.includes("kg-gated-block"), surface + " marker").toBe(false);
  }

  await withMemberPublication(
    async ({ page, password, openViewer, mailUrl, read }) => {
      const staff = page.request;
      const session = await staff.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(session.status()).toBe(201);
      const {
        posts: [draft],
      } = await checkedAdminJson<{ posts: AdminPost[] }>(
        "Save " + cardAudience + "-only button",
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
            plaintext: visibleText,
            excerpt: visibleText,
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
      async function article(viewer: Page, address: string, visible: boolean, audience: string) {
        const response = await viewer.goto(address, { waitUntil: "domcontentloaded" });
        assert(response);
        expect(response.status(), audience).toBe(200);
        checkButton(await response.text(), visible, audience);
        checkButton(await viewer.content(), visible, audience + " DOM");
        const metadata = viewer.locator('meta[property="og:description"]');
        const schema = viewer.locator('script[type="application/ld+json"]');
        if (address !== slug && worker) {
          // Draft previews on the Worker currently omit structured data.
          expect.soft(await metadata.count(), audience).toBe(0);
          expect.soft(await schema.count(), audience).toBe(0);
        } else {
          const excerpt = visible ? visibleText : publicText;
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
        const link = body.getByRole("link", { name: label, exact: true });
        expect.soft(await link.count(), audience).toBe(visible ? 1 : 0);
        if (visible && (await link.count())) {
          expect.soft(await link.isVisible(), audience).toBe(true);
          const href = new URL((await link.getAttribute("href"))!);
          expect.soft(href.origin + href.pathname, audience).toBe(url);
        }
        if (!changed && address === slug) {
          await body.screenshot({
            path: `test-results/${directory}/${worker ? "worker" : "ghost"}-${audience}.png`,
          });
        }
      }
      const preview = "/p/" + draft.uuid + "/?member_status=";
      for (const status of ["anonymous", "free", "paid"]) {
        await article(reader, preview + status, status === cardAudience, "Draft " + status);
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
        if (changed && address === browse) row.excerpt += label;
        // G06b remains open. The pinned search index includes the label of a
        // hidden button. Require the Worker to omit it while a decision is pending.
        if (address === search && !worker) {
          expect.soft(raw).not.toContain(pathSegment);
          expect.soft(row).toMatchObject({ slug: draft.slug, excerpt: visibleText });
          return;
        }
        expect
          .soft(row, "Projected excerpt")
          .toMatchObject({ slug: draft.slug, excerpt: publicText });
        if (address === bySlug) {
          expect.soft(row).toMatchObject({
            access: true,
            html: `<p>${lead}</p>\n\n<p>${end}</p>`,
            plaintext: publicText,
          });
        } else if (address === browse) {
          expect
            .soft(row)
            .toEqual({ slug: draft.slug, plaintext: publicText, excerpt: publicText });
        }
      }
      async function anonymous() {
        for (const address of ["/", slug, "/rss/", bySlug, browse, search]) {
          for (const warm of [false, true]) {
            const result = await read(address);
            expect(result.status).toBe(200);
            if (worker && warm) expect(result.headers.get("x-ghostflare-cache")).toBe("HIT");
            const raw = await result.text();
            if (address !== search || worker)
              checkButton(raw, false, "Public " + address.split("?")[0]);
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
            await article(viewer, slug, cardAudience === (paid ? "paid" : "free"), role);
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
        await article(reader, slug, false, "Anonymous");
        for (const address of [bySlug, browse, search]) {
          const result = await member.page.request.get(address);
          expect(result.status()).toBe(200);
          const raw = await result.text();
          if (address !== search || worker)
            checkButton(raw, false, "Keyed read with cookie " + address.split("?")[0]);
          checkApi(raw, address);
        }
        await anonymous();
      }
    },
    { port: 37800, secondReader: true, complimentaryTiers: true, useStructuredData: true },
  );
}

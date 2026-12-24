import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, followLink, requestLink, withMemberPublication, worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const middle = "Cobalt lanterns mark the first berth.";
const last = "Vermilion pennants mark the last berth.";
const marker = "<!--members-only-->";
const api = "/ghost/api/content/posts/";
const formats = "lexical,html,plaintext";

function documentWithDividers(lead: string) {
  const paragraph = (text: string) => JSON.parse(content(text).lexical).root.children[0];
  const children = [
    ...(lead ? [paragraph(lead)] : []),
    { type: "paywall", version: 1 },
    paragraph(middle),
    { type: "paywall", version: 1 },
    paragraph(last),
  ];
  const preview = lead ? `<p>${lead}</p>` : "";
  return {
    children,
    lexical: JSON.stringify({ root: { type: "root", version: 1, children } }),
    preview,
    html: preview + marker + `<p>${middle}</p>` + marker + `<p>${last}</p>`,
    plaintext: [lead, middle, last].filter(Boolean).join("\n\n"),
  };
}

function checkBody(raw: string, full: boolean, label: string) {
  // Check the whole response for even a shortened excerpt outside the article.
  for (const text of [middle, last]) {
    const needle = full ? text : text.split(" ")[0];
    expect.soft(raw.includes(needle), label + " " + needle).toBe(full);
  }
}

test.each([
  { visibility: "paid", lead: "The harbor opens at dawn." },
  { visibility: "tiers", lead: "" },
])(
  "Repeated dividers use the first boundary on $visibility posts",
  async ({ visibility, lead }) => {
    await withMemberPublication(
      async ({ page, password, openViewer, mailUrl, read }) => {
        const staff = page.request;
        const session = await staff.post(admin + "session/", {
          data: { username: fixture.email, password },
        });
        expect(session.status()).toBe(201);
        const tier = { name: "Quay", monthly_price: 800, yearly_price: 8000, currency: "usd" };
        const { tiers } = await checkedAdminJson<{ tiers: { id: string; slug: string }[] }>(
          "Create a paid tier",
          201,
          () => staff.post(admin + "tiers/", { data: { tiers: [tier] } }),
        );
        const selection = [{ id: tiers[0].id }];
        const access = visibility === "tiers" ? { visibility, tiers: selection } : { visibility };
        const body = documentWithDividers(lead);
        const title = "Signals on the quay";
        const {
          posts: [draft],
        } = await checkedAdminJson<{ posts: AdminPost[] }>("Create restricted draft", 201, () =>
          staff.post(admin + "posts/", {
            params: { formats },
            data: { posts: [{ title, lexical: body.lexical, ...access }] },
          }),
        );
        const path = admin + "posts/" + draft.id + "/";
        async function verifySaved(post: AdminPost, status: string, audience: string) {
          const {
            posts: [saved],
          } = await checkedAdminJson<{ posts: AdminPost[] }>("Read saved post", 200, () =>
            staff.get(path, { params: { formats } }),
          );
          for (const row of [post, saved]) {
            expect(row).toMatchObject({
              id: draft.id,
              status,
              visibility: audience,
              html: body.html,
              plaintext: body.plaintext,
              excerpt: body.plaintext,
            });
            expect(JSON.parse(row.lexical ?? "").root.children).toEqual(body.children);
          }
        }
        await verifySaved(draft, "draft", visibility);
        const reader = await openViewer();
        const slug = "/" + draft.slug + "/";
        const key = (await (await reader.request.get("/")).text()).match(
          /data-key="([a-f0-9]+)"/,
        )?.[1];
        assert(key);
        const keyed = new URLSearchParams({ key, formats: "html,plaintext" });
        const bySlug = api + "slug" + slug + "?" + keyed;
        const browse = api + "?" + new URLSearchParams({ key, fields: "slug,plaintext,excerpt" });
        for (const address of [slug, bySlug]) {
          expect((await reader.request.get(address)).status()).toBe(404);
        }
        async function article(viewer: Page, url: string, full: boolean, label: string) {
          const response = await viewer.goto(url, { waitUntil: "domcontentloaded" });
          assert(response);
          expect(response.status(), label).toBe(200);
          const raw = await response.text();
          checkBody(raw, full, label);
          checkBody(await viewer.content(), full, label + " DOM");
          const section = viewer.locator(".gh-content");
          expect(await section.locator(".gh-post-upgrade-cta").count(), label).toBe(full ? 0 : 1);
          for (const text of [lead, middle, last].filter(Boolean)) {
            expect(
              await section.getByText(text, { exact: true }).isVisible(),
              label + " " + text,
            ).toBe(text === lead || full);
          }
        }
        const preview = "/p/" + draft.uuid + "/?member_status=";
        for (const [status, allowed] of [
          ["anonymous", false],
          ["free", false],
          ["paid", true],
          ["paid&member_tier=" + tiers[0].slug, true],
          ["paid&member_tier=default-product", visibility === "paid"],
        ] as const) {
          await article(reader, preview + status, allowed, "Draft " + status);
        }

        async function publish(post: AdminPost, fields: { visibility: string }) {
          const {
            posts: [live],
          } = await checkedAdminJson<{ posts: AdminPost[] }>(
            "Publish for " + fields.visibility,
            200,
            () =>
              staff.put(path, {
                params: { formats },
                data: { posts: [{ updated_at: post.updated_at, status: "published", ...fields }] },
              }),
          );
          await verifySaved(live, "published", fields.visibility);
          return live;
        }
        function checkApi(raw: string, address: string, full: boolean, alterExcerpt = false) {
          checkBody(raw, full, "Content API");
          const row = JSON.parse(raw).posts.find((p: { slug: string }) => p.slug === draft.slug);
          if (alterExcerpt) row.excerpt = last;
          const text = full ? body.plaintext : lead;
          expect(row).toMatchObject({ slug: draft.slug, plaintext: text, excerpt: text });
          if (address === bySlug) {
            expect(row).toMatchObject({ access: full, html: full ? body.html : body.preview });
          } else {
            expect(row).not.toHaveProperty("html");
            expect(row).not.toHaveProperty("access");
          }
        }
        async function repeatPublicReads(full: boolean, alter = false) {
          for (const address of ["/", slug, "/rss/", bySlug, browse]) {
            for (const warm of [false, true]) {
              const response = await read(address);
              expect(response.status).toBe(200);
              if (worker && warm) expect(response.headers.get("x-ghostflare-cache")).toBe("HIT");
              const raw = await response.text();
              if (address.startsWith(api)) {
                const altered = alter && warm && visibility === "tiers" && address === browse;
                checkApi(raw, address, full, altered);
              } else {
                const altered = alter && warm && visibility === "paid" && address === slug;
                expect(raw.includes(title), "Retain the article on " + address).toBe(true);
                checkBody(altered ? raw + middle : raw, full, "Anonymous " + address);
                if (lead) expect(raw.includes(lead)).toBe(true);
              }
            }
          }
        }
        const live = await publish(draft, { visibility: "public" });
        await article(reader, slug, true, "Public");
        await repeatPublicReads(true);
        await publish(live, access);
        await repeatPublicReads(false, changed);

        const email = "quay@example.test";
        const {
          members: [member],
        } = await checkedAdminJson<{ members: { id: string }[] }>("Create free reader", 201, () =>
          staff.post(admin + "members/", {
            data: { members: [{ email, newsletters: [] }] },
          }),
        );
        const viewer = await openViewer();
        await viewer.goto("/");
        await requestLink(viewer, "signin", email);
        await followLink(viewer, mailUrl, "signin", 1, email);
        await article(viewer, slug, false, "Free");
        for (const granted of [true, false]) {
          const result = await checkedAdminJson<{ members: { status: string }[] }>(
            "Change complimentary access",
            200,
            () =>
              staff.put(admin + "members/" + member.id + "/", {
                data: { members: [{ email, tiers: granted ? selection : [] }] },
              }),
          );
          expect(result.members[0].status).toBe(granted ? "comped" : "free");
          await article(viewer, slug, granted, granted ? "Granted" : "Revoked");
          await article(reader, slug, false, "Anonymous");
          // A member cookie does not grant access to a keyed Content API client.
          for (const address of [bySlug, browse]) {
            const response = await viewer.request.get(address);
            expect(response.status()).toBe(200);
            checkApi(await response.text(), address, false);
          }
          await repeatPublicReads(false);
        }
      },
      { port: 37700, secondReader: true, complimentaryTiers: true, useStructuredData: true },
    );
  },
);

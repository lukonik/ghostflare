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

function buttonCard(
  link: typeof timetable,
  visibility: object,
  web: "everyone" | "nobody" | { nonMember: boolean; memberSegment: string },
) {
  const url = `https://example.test/${link.path}/`;
  const card = `<div class="kg-card kg-button-card kg-align-center"><a href="${url}" class="kg-btn kg-btn-accent">${link.label}</a></div>`;
  let html = web === "nobody" ? "" : card;
  if (typeof web === "object") {
    const marker = `<!--kg-gated-block:begin nonMember:${web.nonMember} memberSegment:"${web.memberSegment}" -->`;
    html = `\n${marker}${card}<!--kg-gated-block:end-->\n`;
  }
  return {
    ...link,
    url,
    html,
    card,
    node: {
      type: "button",
      version: 1,
      alignment: "center",
      buttonText: link.label,
      buttonUrl: url,
      visibility,
    },
  };
}

function webButton(
  link: typeof timetable,
  nonMember: boolean,
  memberSegment: string,
  emailSegment: string,
) {
  const web = { nonMember, memberSegment };
  return buttonCard(link, { web, email: { memberSegment: emailSegment } }, web);
}

const freeOnly = webButton(timetable, false, "status:free", members);
const paidOnly = webButton(timetable, false, "status:-free", "status:free");
const membersOnly = webButton(timetable, false, members, "status:free");
const guestsOnly = webButton(invitation, true, "", "status:-free");
const guestsAndPaid = webButton(timetable, true, "status:-free", "status:free");
const guestsAndFree = webButton(invitation, true, "status:free", "status:-free");
// A newsletter-only button contributes neither a marker nor its surrounding newlines.
const newsletterOnly = buttonCard(
  timetable,
  { web: { nonMember: false, memberSegment: "" }, email: { memberSegment: "status:free" } },
  "nobody",
);
const legacyPublic = [
  buttonCard(timetable, { emailOnly: false, segment: "status:free" }, "everyone"),
  buttonCard(
    invitation,
    { showOnWeb: true, showOnEmail: true, segment: "status:paid" },
    "everyone",
  ),
];
const publicWithOmittedEmail = buttonCard(
  timetable,
  { showOnWeb: true, segment: "status:paid" },
  "everyone",
);
const hiddenWithOmittedEmail = buttonCard(
  invitation,
  { showOnWeb: false, segment: "status:paid" },
  "nobody",
);
// A legacy newsletter segment never restricts the default web audience.
const omittedWeb = [
  buttonCard(timetable, { showOnEmail: true, segment: "status:paid" }, "everyone"),
  buttonCard(invitation, { showOnEmail: false, segment: "status:paid" }, "everyone"),
  buttonCard({ label: "Amber ticket", path: "pier-ticket" }, { showOnEmail: true }, "everyone"),
  buttonCard({ label: "Indigo route", path: "island-route" }, { showOnEmail: false }, "everyone"),
];
const noLegacyFlags = [
  buttonCard(timetable, {}, "everyone"),
  buttonCard(invitation, { segment: "status:paid" }, "everyone"),
];
type Button = ReturnType<typeof buttonCard>;

test.each([
  {
    name: "default visibility with no legacy flags on",
    directory: "web-button-no-legacy-flags",
    buttons: noLegacyFlags,
    visibleTo: { anonymous: noLegacyFlags, free: noLegacyFlags, paid: noLegacyFlags },
  },
  {
    name: "an omitted web flag on legacy",
    directory: "web-button-omitted-web",
    buttons: omittedWeb,
    visibleTo: { anonymous: omittedWeb, free: omittedWeb, paid: omittedWeb },
  },
  {
    name: "an omitted email flag on legacy",
    directory: "web-button-omitted-email",
    buttons: [publicWithOmittedEmail, hiddenWithOmittedEmail],
    visibleTo: {
      anonymous: [publicWithOmittedEmail],
      free: [publicWithOmittedEmail],
      paid: [publicWithOmittedEmail],
    },
  },
  {
    name: "legacy public",
    directory: "web-button-legacy-public",
    buttons: legacyPublic,
    visibleTo: { anonymous: legacyPublic, free: legacyPublic, paid: legacyPublic },
  },
  {
    name: "legacy hidden",
    directory: "web-button-legacy",
    buttons: [
      buttonCard(timetable, { emailOnly: true, segment: "status:free" }, "nobody"),
      buttonCard(
        invitation,
        { showOnWeb: false, showOnEmail: true, segment: "status:paid" },
        "nobody",
      ),
    ],
    visibleTo: { anonymous: [], free: [], paid: [] },
  },
  {
    name: "hidden",
    directory: "web-button-hidden",
    buttons: [newsletterOnly],
    visibleTo: { anonymous: [], free: [], paid: [] },
  },
  {
    name: "free-only",
    directory: "web-button",
    buttons: [freeOnly],
    visibleTo: { anonymous: [], free: [freeOnly], paid: [] },
  },
  {
    name: "paid-only",
    directory: "web-button-paid",
    buttons: [paidOnly],
    visibleTo: { anonymous: [], free: [], paid: [paidOnly] },
  },
  {
    name: "complementary member and guest",
    directory: "web-button-complementary",
    buttons: [membersOnly, guestsOnly],
    visibleTo: { anonymous: [guestsOnly], free: [membersOnly], paid: [membersOnly] },
  },
  {
    name: "shared guest and single-segment",
    directory: "web-button-shared",
    buttons: [guestsAndPaid, guestsAndFree],
    visibleTo: {
      anonymous: [guestsAndPaid, guestsAndFree],
      free: [guestsAndFree],
      paid: [guestsAndPaid],
    },
  },
])("A public article respects $name web buttons as reader grants change", compareWebButtons);

async function compareWebButtons({
  name,
  directory,
  buttons,
  visibleTo,
}: {
  name: string;
  directory: string;
  buttons: Button[];
  visibleTo: Record<Audience, Button[]>;
}) {
  const paragraph = (text: string) => JSON.parse(content(text).lexical).root.children[0];
  const children = [paragraph(lead), ...buttons.map((button) => button.node), paragraph(end)];
  const lexical = JSON.stringify({ root: { type: "root", version: 1, children } });
  const html = `<p>${lead}</p>${buttons.map((button) => button.html).join("")}<p>${end}</p>`;
  // Public cards have no markers or intervening whitespace. Gated cards
  // retain their surrounding newlines even when the link disappears.
  const rendered = buttons.filter((button) => button.html);
  const gated = rendered.some((button) => button.html !== button.card);
  const labels = rendered.map((button) => button.label).join(gated ? "\n\n" : "");
  const storedText = [lead, ...(labels ? [labels] : []), end].join(gated ? "\n\n\n" : "\n\n");
  function excerpt(visible: Button[]) {
    if (visible.length === rendered.length) return storedText;
    if (!visible.length) return `${lead}\n\n\n\n${end}`;
    return visible[0] === rendered[0]
      ? `${lead}\n\n\n${visible[0].label}\n\n\n\n\n${end}`
      : `${lead}\n\n\n\n\n${visible[0].label}\n\n\n${end}`;
  }
  const publicText = excerpt(visibleTo.anonymous);

  function checkButtons(raw: string, visible: Button[], surface: string) {
    for (const button of buttons) {
      for (const needle of [button.label.split(" ")[0], button.path]) {
        expect.soft(raw.includes(needle), surface + " " + needle).toBe(visible.includes(button));
      }
    }
    expect.soft(raw.includes("kg-gated-block"), surface + " marker").toBe(false);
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
      } = await checkedAdminJson<{ posts: AdminPost[] }>("Save " + name + " web buttons", 201, () =>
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
      const publicButtons = rendered.map((button) => {
        const card = visibleTo.anonymous.includes(button)
          ? button.card.replace(button.url, attributed(button.url))
          : "";
        return gated ? "\n" + card + "\n" : card;
      });
      const publicHtml = `<p>${lead}</p>${publicButtons.join("")}<p>${end}</p>`;
      async function article(viewer: Page, address: string, status: Audience, audience: string) {
        const visible = visibleTo[status];
        const response = await viewer.goto(address, { waitUntil: "domcontentloaded" });
        assert(response);
        expect(response.status(), audience).toBe(200);
        checkButtons(await response.text(), visible, audience);
        checkButtons(await viewer.content(), visible, audience + " DOM");
        const metadata = viewer.locator('meta[property="og:description"]');
        const twitter = viewer.locator('meta[name="twitter:description"]');
        const schema = viewer.locator('script[type="application/ld+json"]');
        if (address !== slug && worker) {
          // Draft previews on the Worker currently omit structured data.
          expect.soft(await metadata.count(), audience).toBe(0);
          expect.soft(await twitter.count(), audience).toBe(0);
          expect.soft(await schema.count(), audience).toBe(0);
        } else {
          const expected = excerpt(visible);
          const description = await metadata.getAttribute("content");
          expect.soft(description, audience + " metadata").toBe(expected);
          expect.soft(await twitter.getAttribute("content"), audience + " Twitter").toBe(expected);
          const article = JSON.parse((await schema.textContent())!);
          expect
            .soft(article, audience)
            .toMatchObject({ "@type": "Article", description: expected });
        }
        const body = viewer.locator(".gh-content");
        expect(await body.locator(".gh-post-upgrade-cta").count(), audience).toBe(0);
        for (const text of [lead, end])
          expect(await body.getByText(text, { exact: true }).isVisible(), audience).toBe(true);
        for (const button of buttons) {
          const link = body.getByRole("link", { name: button.label, exact: true });
          const count = await link.count();
          expect.soft(count, audience + " " + button.label).toBe(visible.includes(button) ? 1 : 0);
          if (visible.includes(button) && count) {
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
        if (changed && address === browse) row.excerpt += buttons[0].label;
        // G06b remains open. The pinned search index includes the label of a
        // hidden button. Require the Worker to omit it while a decision is pending.
        if (address === search && !worker && gated) {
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
          if (address === search && !worker && gated) return;
          for (const button of buttons) {
            if (visibleTo.anonymous.includes(button))
              expect.soft(raw, surface).toContain(button.label);
            else expect.soft(raw, surface).not.toContain(button.label.split(" ")[0]);
          }
        } else {
          checkButtons(raw, visibleTo.anonymous, surface);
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
            if (address === "/rss/" && visibleTo.anonymous.length) {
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
                .soft(links, "Guest feed buttons")
                .toEqual(
                  visibleTo.anonymous.map((button) => [button.label, attributed(button.url)]),
                );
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

import type { APIRequestContext, APIResponse, Locator, Page, Response } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const membersPath = admin + "members/";
const newslettersPath = admin + "newsletters/";
const postsPath = admin + "posts/";
const output = "test-results/newsletter-preview";
const title = "The lantern edition";
const opening = "Tonight's ferry timetable";
const gated = "The last boat boards at the lantern pier.";
const dispatch = "Dockside Dispatch";
const timetableUrl = "https://example.test/timetable?boat=night#wharf";
const routeUrl = "https://example.test/routes?line=harbor#map";
const tiers = [
  { name: "Harbor Pass", slug: "harbor-pass", monthly_price: 800, yearly_price: 8000 },
  { name: "Channel Pass", slug: "channel-pass", monthly_price: 1200, yearly_price: 12000 },
];
const audience = [
  { email: "dock-reader@example.test", newsletters: [0, 1] },
  { email: "main-reader@example.test", newsletters: [0] },
  { email: "dispatch-reader@example.test", newsletters: [1] },
  { email: "unsubscribed@example.test", newsletters: [] },
  { email: "harbor-pass@example.test", newsletters: [0, 1], tier: 0 },
  { email: "channel-pass@example.test", newsletters: [1], tier: 1 },
];

interface Newsletter {
  id: string;
  uuid: string;
  name: string;
  slug: string;
}

interface Preview {
  html: string;
  plaintext: string;
  subject: string;
}

async function json(response: APIResponse, status: number, action: string) {
  expect(response.status(), action).toBe(status);
  return response.json();
}

async function seedAudience(api: APIRequestContext) {
  const active = { status: "active", limit: "all" };
  const {
    newsletters: [primary],
  }: { newsletters: Newsletter[] } = await json(
    await api.get(newslettersPath, { params: active }),
    200,
    "Browse active newsletters",
  );
  const {
    newsletters: [secondary],
  }: { newsletters: Newsletter[] } = await json(
    await api.post(newslettersPath, {
      data: { newsletters: [{ name: dispatch, subscribe_on_signup: false }] },
    }),
    201,
    "Create a second newsletter",
  );
  assert(primary && secondary);
  const newsletters = [primary, secondary];

  const tierIds: string[] = [];
  for (const tier of tiers) {
    const created = await json(
      await api.post(admin + "tiers/", { data: { tiers: [{ ...tier, currency: "usd" }] } }),
      201,
      "Create a paid tier",
    );
    tierIds.push(created.tiers[0].id);
  }

  for (const member of audience) {
    const subscriptions = member.newsletters.map((index) => ({ id: newsletters[index].id }));
    const {
      members: [saved],
    } = await json(
      await api.post(membersPath, {
        data: { members: [{ email: member.email, newsletters: subscriptions }] },
      }),
      201,
      "Create a synthetic member with explicit newsletter subscriptions",
    );
    expect(saved.newsletters.map(({ id }: Newsletter) => id).sort()).toEqual(
      subscriptions.map(({ id }) => id).sort(),
    );
    if (member.tier !== undefined) {
      const tierId = tierIds[member.tier];
      const edited = await json(
        await api.put(membersPath + saved.id + "/", {
          data: { members: [{ email: member.email, tiers: [{ id: tierId }] }] },
        }),
        200,
        "Grant a complimentary tier",
      );
      expect(edited.members[0]).toMatchObject({ status: "comped", tiers: [{ id: tierId }] });
    }
  }
  return { newsletters, tierIds };
}

async function draft(api: APIRequestContext, tierId: string) {
  const { root } = JSON.parse(content(opening).lexical);
  const text = root.children[0].children[0];
  root.children[0].children = [
    { ...text, format: 1 },
    { ...text, text: " is ready. " },
    {
      type: "link",
      version: 1,
      url: timetableUrl,
      children: [{ ...text, text: "Check sailings" }],
    },
  ];
  root.children.push(
    {
      type: "button",
      version: 1,
      buttonText: "See the route",
      buttonUrl: routeUrl,
      alignment: "center",
    },
    { type: "paywall", version: 1 },
    ...JSON.parse(content(gated).lexical).root.children,
  );
  const {
    posts: [saved],
  } = await json(
    await api.post(postsPath, { data: { posts: [{ title, lexical: JSON.stringify({ root }) }] } }),
    201,
    "Save the email preview draft",
  );
  const {
    posts: [post],
  } = await json(
    await api.put(postsPath + saved.id + "/", {
      data: {
        posts: [{ updated_at: saved.updated_at, visibility: "tiers", tiers: [{ id: tierId }] }],
      },
    }),
    200,
    "Set the draft's access to Harbor Pass",
  );
  return post;
}

function recipientFilter(newsletter: Newsletter, selection: string) {
  return `newsletters.slug:'${newsletter.slug}'+email_disabled:0+(${selection})`;
}

async function checkRecipients(
  api: APIRequestContext,
  newsletter: Newsletter,
  selection: string,
  indexes: number[],
) {
  const filter = recipientFilter(newsletter, selection);
  const results = await json(
    await api.get(membersPath, { params: { filter, limit: "all", order: "id", page: "1" } }),
    200,
    `Browse ${newsletter.name} recipients for ${selection}`,
  );
  const expected = indexes.map((index) => audience[index].email).sort();
  expect(results.meta.pagination.total).toBe(expected.length);
  expect(results.members.map((member: { email: string }) => member.email).sort()).toEqual(expected);
  return filter;
}

async function checkPreview(
  page: Page,
  path: string,
  params: Record<string, string>,
  canRead: boolean,
  newsletter: Newsletter,
  subject = title,
) {
  const { email_previews }: { email_previews: Preview[] } = await json(
    await page.request.get(path, { params }),
    200,
    "Read the email preview",
  );
  expect(email_previews).toHaveLength(1);
  const [preview] = email_previews;
  expect(preview.subject).toBe(subject);
  const projection = await page.evaluate(
    ({ html, opening }) => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      return {
        unsubscribe: doc.querySelector('a[href*="/unsubscribe/"]')?.getAttribute("href"),
        bold: Array.from(doc.querySelectorAll("strong, b")).some(
          (node) => node.textContent === opening,
        ),
        links: Array.from(doc.querySelectorAll("a"))
          .filter((node) =>
            ["Check sailings", "See the route"].includes(node.textContent?.trim() ?? ""),
          )
          .map((node) => ({ text: node.textContent?.trim(), href: node.getAttribute("href") })),
      };
    },
    { html: preview.html, opening },
  );
  expect(projection.bold, "Formatted introductory paragraph").toBe(true);
  assert(projection.unsubscribe, "Preview includes a newsletter unsubscribe link");
  const unsubscribe = new URL(projection.unsubscribe);
  expect(unsubscribe.pathname).toBe("/unsubscribe/");
  expect(unsubscribe.searchParams.get("newsletter")).toBe(newsletter.uuid);
  expect(unsubscribe.searchParams.get("uuid")).toBe("example-uuid");
  expect(Boolean(unsubscribe.searchParams.get("key"))).toBe(true);
  expect(projection.links.map((link) => link.text)).toEqual(["Check sailings", "See the route"]);
  for (const [index, url] of [timetableUrl, routeUrl].entries()) {
    const href = projection.links[index].href;
    assert(href, "Email link has a destination");
    expect(href, "Preview links do not add tracking").toBe(url);
    expect(preview.plaintext).toContain(url);
  }
  expect(preview.plaintext).toContain(opening);
  expect(preview.plaintext).toContain("Check sailings");
  const observed = changed && !canRead ? `${preview.html}<p>${gated}</p>` : preview.html;
  expect(observed.includes(gated), "Email preview HTML gates the protected paragraph").toBe(
    canRead,
  );
  expect(
    preview.plaintext.includes(gated),
    "Email preview plaintext gates the protected paragraph",
  ).toBe(canRead);
  expect(preview.html.includes("Become a paid member")).toBe(!canRead);
  for (const member of audience) {
    expect(preview.html.includes(member.email) || preview.plaintext.includes(member.email)).toBe(
      false,
    );
  }
}

async function capture(page: Page, scene: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `${output}/${worker ? "worker" : "ghost"}-${scene}.png`,
    animations: "disabled",
  });
}

async function select(page: Page, control: Locator, option: string | RegExp) {
  if (await control.evaluate((node) => node.tagName === "SELECT")) {
    const options = await control.locator("option").allTextContents();
    const label = options.find((value) =>
      typeof option === "string" ? value === option : option.test(value),
    );
    assert(label, "The select contains the requested option");
    await control.selectOption({ label });
  } else {
    await control.click();
    await page.getByRole("option", { name: option }).click();
  }
}

test("Select a newsletter audience and preview the draft email without sending it", async () => {
  await withMemberPublication(
    async ({ page, password, mailUrl, openViewer }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.route("https://fonts.bunny.net/css?**", (route) =>
        route.fulfill({ contentType: "text/css", body: "" }),
      );
      const api = page.request;
      const session = await api.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(session.status(), "Sign in as the owner").toBe(201);
      const {
        newsletters: [primary, secondary],
        tierIds,
      } = await seedAudience(api);
      const post = await draft(api, tierIds[0]);
      const baselineMail = await (await fetch(mailUrl)).json();
      const path = admin + "email_previews/posts/" + post.id + "/";

      // Direct keys make the Ghost UI expose its paid controls. Stripe is routed to the
      // existing loopback fake, and assignment used the isolated complimentary fixture.
      if (!worker) {
        await json(
          await api.put(admin + "settings/", {
            data: {
              settings: [
                { key: "stripe_secret_key", value: "sk_test_parity" },
                { key: "stripe_publishable_key", value: "pk_test_parity" },
              ],
            },
          }),
          200,
          "Enable Ghost's paid preview controls against the Stripe fake",
        );
      }

      await checkRecipients(api, primary, "status:free,status:-free", [0, 1, 4]);
      await checkRecipients(api, secondary, "status:free,status:-free", [0, 2, 4, 5]);
      await checkRecipients(api, secondary, "status:free", [0, 2]);
      await checkRecipients(api, secondary, "status:-free", [4, 5]);
      await checkRecipients(api, secondary, "tier:'harbor-pass'", [4]);
      const channelFilter = await checkRecipients(api, secondary, "tier:'channel-pass'", [5]);
      await checkRecipients(api, secondary, "status:free,tier:'harbor-pass'", [0, 2, 4]);

      await page.goto(`/ghost/#/editor/post/${post.id}`);
      await page.getByRole("button", { name: "Preview", exact: true }).waitFor();
      const previewParams = { newsletter: secondary.slug };
      await checkPreview(page, path, { ...previewParams, member_status: "free" }, false, secondary);
      await checkPreview(page, path, { ...previewParams, member_status: "paid" }, true, secondary);
      await checkPreview(
        page,
        path,
        { ...previewParams, member_status: "paid", member_tier: tiers[0].slug },
        true,
        secondary,
      );
      await checkPreview(
        page,
        path,
        { ...previewParams, member_status: "paid", member_tier: tiers[1].slug },
        false,
        secondary,
      );
      expect((await api.get(path, { params: { member_status: "comped" } })).status()).toBe(422);
      const anonymous = await openViewer();
      const denial = await anonymous.request.get(path, { params: previewParams });
      expect(denial.status(), "Anonymous email preview request").toBe(403);
      expect((await denial.json()).errors[0].type).toBe("NoPermissionError");
      expect((await denial.text()).includes(gated)).toBe(false);

      // Compare the final recipient count returned for the editor's exact filter.
      let read: Response | undefined;
      const recordCount = (response: Response) => {
        const url = new URL(response.url());
        if (url.pathname === membersPath && url.searchParams.get("filter") === channelFilter) {
          read = response;
        }
      };
      page.on("response", recordCount);
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      if (!worker) {
        const mode = page.getByTestId("publish-setting-publish-type");
        await mode.getByRole("button").click();
        await mode.getByRole("radio", { name: "Publish and email" }).click();
      }
      const recipients = page.getByTestId("publish-setting-email-recipients");
      await recipients.getByRole("button").first().click();
      const newsletterSelect = page.getByTestId("publish-newsletter-select");
      await select(page, newsletterSelect, /^Dockside Dispatch(?:\s|$)/);
      const free = page.getByTestId("publish-recipient-free");
      const paid = page.getByTestId("publish-recipient-paid");
      const specific = page.getByTestId("publish-recipient-specific");
      await free.setChecked(false);
      await paid.setChecked(false);
      await specific.setChecked(true);
      const segments = page.getByTestId("publish-recipient-segments");
      // The draft inherits Harbor. Select a second tier, then remove the
      // first one. Either alone counts one, so check the exact filter too.
      const remove = segments.getByRole("button", { name: "Remove Harbor Pass", exact: true });
      await remove.waitFor();
      const search = segments.getByRole("combobox");
      await search.fill("Channel Pass");
      await page.getByRole("option", { name: "Channel Pass", exact: true }).click();
      if ((await search.getAttribute("aria-expanded")) === "true") await search.press("Escape");
      await segments.getByRole("button", { name: "Remove Channel Pass", exact: true }).waitFor();
      await remove.click();
      if ((await search.getAttribute("aria-expanded")) === "true") await search.press("Escape");
      await expect
        .poll(() => recipients.getByRole("button").first().innerText())
        .toMatch(/\b1\b.*subscriber of Dockside Dispatch/);
      page.off("response", recordCount);
      assert(read, "The editor requests the Channel Pass count for Dockside Dispatch");
      expect(read.status()).toBe(200);
      const requestParams = new URL(read.url()).searchParams;
      expect([
        requestParams.get("order"),
        requestParams.get("limit"),
        requestParams.get("page"),
      ]).toEqual(["id", "1", "1"]);
      expect((await read.json()).meta.pagination.total).toBe(1);
      await capture(page, "audience-1280");
      await page.getByTestId("publish-continue").click();
      await page.getByTestId("publish-flow-confirm").waitFor();
      await page
        .getByTestId("publish-flow-modal")
        .getByRole("button", { name: /^Close/ })
        .click();

      await page.getByRole("button", { name: "Preview", exact: true }).click();
      const modal = page.getByTestId("post-preview-modal");
      await modal.getByRole("tab", { name: "Email" }).click();
      await select(
        page,
        modal.getByRole("combobox", { name: "Newsletter" }),
        /^Dockside Dispatch(?:\s|$)/,
      );
      await select(page, modal.getByRole("combobox", { name: "Preview as" }), "Specific tier");
      await select(page, modal.getByRole("combobox", { name: "Tier" }), "Harbor Pass");
      const frame = modal.getByTestId("post-preview-email-frame");
      await frame.contentFrame().getByText(gated, { exact: true }).waitFor();
      expect(await frame.getAttribute("sandbox")).not.toContain("allow-scripts");
      await capture(page, "email-desktop-1280");

      await select(page, modal.getByRole("combobox", { name: "Tier" }), "Channel Pass");
      await frame.contentFrame().getByText("Become a paid member").waitFor();
      expect(await frame.contentFrame().getByText(gated, { exact: true }).count()).toBe(0);
      await modal.getByLabel("Mobile", { exact: true }).click();
      await frame.contentFrame().getByText(opening, { exact: true }).waitFor();
      await page.setViewportSize({ width: 390, height: 844 });
      await capture(page, "email-mobile-390");
      const upgrade = frame.contentFrame().getByRole("link", { name: "Upgrade", exact: true });
      await upgrade.scrollIntoViewIfNeeded();
      expect(await upgrade.getAttribute("href")).toBe(post.url + "#/portal/signup");
      await modal.getByRole("button", { name: /^Close/ }).click();

      const {
        posts: [reopened],
      } = await json(
        await api.get(postsPath + post.id + "/?include=email&formats=lexical"),
        200,
        "Read the draft after preview",
      );
      expect(reopened).toMatchObject({
        id: post.id,
        status: "draft",
        published_at: null,
        email: null,
      });
      expect(JSON.parse(reopened.lexical)).toEqual(JSON.parse(post.lexical));
      const subject = "A late crossing from the lantern pier";
      await json(
        await api.put(postsPath + post.id + "/", {
          data: { posts: [{ updated_at: reopened.updated_at, email_subject: subject }] },
        }),
        200,
        "Save a custom email subject",
      );
      await checkPreview(
        page,
        path,
        { ...previewParams, member_status: "paid" },
        true,
        secondary,
        subject,
      );
      expect((await anonymous.request.get(`/${post.slug}/`)).status()).toBe(404);
      if (!worker) {
        const { emails } = await json(
          await api.get(admin + "emails/"),
          200,
          "Read bulk email records",
        );
        expect(emails).toEqual([]);
        expect(await (await fetch(new URL("/bulk-mail/", mailUrl))).json()).toBe(0);
      }
      const mailbox = await (await fetch(mailUrl)).json();
      expect(
        mailbox.length,
        "Mailbox count stays unchanged during audience selection and preview",
      ).toBe(baselineMail.length);
    },
    { port: 2500, bulkMail: true, complimentaryTiers: true, stripeSecret: "parity-fixture" },
  );
});

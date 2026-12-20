import { test, expect } from "vitest";
import type { Page } from "playwright";
import { fixture } from "../fixture";
import { content } from "../../database/test/content";
import { admin, withMemberPublication, worker } from "../member-helpers";

const name = "Harbor Circle";
async function login(page: Page, password: string) {
  const result = await page.request.post(admin + "session/", {
    data: { username: fixture.email, password },
  });
  expect(result.status()).toBe(201);
}

async function capture(page: Page, scene: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: "test-results/tier-admin/" + (worker ? "worker" : "ghost") + "-" + scene + ".png",
    animations: "disabled",
  });
}

// Mirror Ghost's TiersSection.createTier and settings/access-section.tsx.
// The Worker uses a native select and checkboxes for the same choices.
test("An Owner creates a tier, restricts a draft and previews it by tier slug", async () => {
  await withMemberPublication(
    async ({ page, password, openViewer, origin }) => {
      await login(page, password);
      if (!worker) {
        // Ghost waits for a preloaded stylesheet before rendering Settings.
        await page.route("https://fonts.bunny.net/css?**", (route) =>
          route.fulfill({ contentType: "text/css", body: "" }),
        );
        // The Ghost settings screen hides Add tier without a provider. Expose
        // the control only in this browser. All writes still hit the real API,
        // with no Stripe client, real keys or remote browser requests.
        await page.route(
          (url) => url.origin === origin && url.pathname === admin + "settings/",
          async (route) => {
            if (route.request().method() !== "GET") return route.fallback();
            const response = await route.fetch({ maxRedirects: 0 });
            const data = await response.json();
            for (const key of ["stripe_secret_key", "stripe_publishable_key"]) {
              const field = data.settings.find((row: { key: string }) => row.key === key);
              if (field) field.value = "local-fixture";
              else data.settings.push({ key, value: "local-fixture" });
            }
            await route.fulfill({ response, json: data });
          },
        );
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/ghost/#/settings/tiers");
      await page.getByTestId("tiers").getByRole("button", { name: "Add tier" }).click();
      const modal = page.getByTestId("tier-detail-modal");
      await modal.getByLabel("Name", { exact: true }).fill(name);
      await modal.getByLabel("Monthly price").fill("8");
      await modal.getByLabel("Yearly price").fill("80");
      await capture(page, "new");
      const [created] = await Promise.all([
        page.waitForResponse(
          (r) => new URL(r.url()).pathname === admin + "tiers/" && r.request().method() === "POST",
        ),
        modal.getByRole("button", { name: "Save", exact: true }).click(),
      ]);
      expect(created.status()).toBe(201);
      const [tier] = (await created.json()).tiers;
      expect(tier).toMatchObject({ name, type: "paid", monthly_price: 800, yearly_price: 8000 });
      if (!worker) await modal.getByRole("button", { name: "Close", exact: true }).click();
      await modal.waitFor({ state: "hidden" });
      const { lexical } = content(fixture.body);
      const draftResult = await page.request.post(admin + "posts/", {
        data: { posts: [{ title: fixture.title, lexical }] },
      });
      expect(draftResult.status()).toBe(201);
      const [draft] = (await draftResult.json()).posts;
      const path = admin + "posts/" + draft.id + "/";
      const watch = () =>
        page.waitForResponse(
          (r) =>
            new URL(r.url()).pathname === path &&
            r.request().method() === "PUT" &&
            r.request().postDataJSON().posts[0].visibility === "tiers",
        );
      await page.goto("/ghost/#/editor/post/" + draft.id + "/");
      await page.getByTestId("settings-menu-toggle").click();
      const access = page.getByTestId("settings-visibility-select");
      const [switched] = await Promise.all([
        watch(),
        (async () => {
          if (worker) return access.selectOption("tiers");
          await access.click();
          await page.getByRole("option", { name: "Specific tier(s)", exact: true }).click();
        })(),
      ]);
      expect(switched.status()).toBe(200);
      const [restricted] = await Promise.all([
        watch(),
        worker
          ? page.getByRole("checkbox", { name: fixture.site }).uncheck()
          : page.getByRole("button", { name: "Remove " + fixture.site, exact: true }).click(),
      ]);
      expect(restricted.status()).toBe(200);
      const [saved] = (await restricted.json()).posts;
      expect(saved.visibility).toBe("tiers");
      expect(saved.tiers.map((t: { id: string }) => t.id)).toEqual([tier.id]);
      await page.reload();
      await page
        .getByTestId("settings-menu-toggle")
        .and(page.locator('[aria-expanded="true"]'))
        .waitFor();
      if (worker) {
        expect(await page.getByRole("checkbox", { name }).isChecked()).toBe(true);
        expect(await page.getByRole("checkbox", { name: fixture.site }).isChecked()).toBe(false);
      } else {
        await page.getByRole("button", { name: "Remove " + name, exact: true }).waitFor();
        expect(
          await page.getByRole("button", { name: "Remove " + fixture.site, exact: true }).count(),
        ).toBe(0);
      }
      await page.getByTestId("editor-body").getByText(fixture.body, { exact: true }).waitFor();
      await capture(page, "selection");
      const reader = await openViewer();
      for (const [query, allowed] of [
        ["free", false],
        ["paid", true],
        ["paid&member_tier=" + tier.slug, true],
        ["paid&member_tier=default-product", false],
        ["paid&member_tier=missing", false],
      ] as const) {
        const preview = await reader.request.get("/p/" + draft.uuid + "/?member_status=" + query);
        expect(preview.status(), query).toBe(200);
        const raw = await preview.text();
        expect(raw.includes(fixture.body), query).toBe(allowed);
        if (worker) expect(preview.headers()["cache-control"]).toContain("no-store");
      }
      expect((await reader.request.get("/" + draft.slug + "/")).status()).toBe(404);
      if (worker) {
        const path = admin + "tiers/" + tier.id + "/";
        const benefits = ["Weekend edition\nwith bonus essays", "Archive"];
        const setup = await page.request.put(path, { data: { tiers: [{ benefits }] } });
        expect(setup.status()).toBe(200);
        await page.goto("/ghost/#/settings/tiers");
        await page.reload();
        await page.getByRole("button", { name: "Edit " + name }).click();
        await modal.getByLabel("Monthly price").fill("9");
        const [edited] = await Promise.all([
          page.waitForResponse(
            (r) => new URL(r.url()).pathname === path && r.request().method() === "PUT",
          ),
          modal.getByRole("button", { name: "Save", exact: true }).click(),
        ]);
        expect(edited.status()).toBe(200);
        expect((await edited.json()).tiers[0]).toMatchObject({ monthly_price: 900, benefits });
      }
    },
    { port: 2396 },
  );
});

test.runIf(worker)(
  "Grant and revoke one tier from member details without altering newsletters",
  async () => {
    await withMemberPublication(async ({ page, password }) => {
      await login(page, password);
      const created = await page.request.post(admin + "members/", {
        data: { members: [{ email: "test-reader@example.test", name: "Ferry Reader" }] },
      });
      expect(created.status()).toBe(201);
      const [member] = (await created.json()).members;
      await page.goto("/ghost/#/members/" + member.id + "/");
      const read = async () =>
        (await (await page.request.get(admin + "members/" + member.id + "/")).json()).members[0];
      await page.getByTestId("add-complimentary").click();
      await page.getByTestId("comp-tier-select").selectOption({ label: fixture.site });
      await page
        .getByTestId("add-comp-modal")
        .getByRole("button", { name: "Add", exact: true })
        .click();
      await page
        .getByTestId("member-subscription-tier")
        .filter({ hasText: fixture.site })
        .waitFor();
      expect(await read()).toMatchObject({
        status: "comped",
        newsletters: member.newsletters,
        tiers: [{ name: fixture.site }],
      });
      await page.reload();
      await page.getByRole("button", { name: "Remove complimentary subscription" }).click();
      await page
        .getByTestId("remove-comp-modal")
        .getByRole("button", { name: "Remove", exact: true })
        .click();
      await page.getByTestId("add-complimentary").waitFor();
      expect(await read()).toMatchObject({
        status: "free",
        newsletters: member.newsletters,
        tiers: [],
      });
    });
  },
);

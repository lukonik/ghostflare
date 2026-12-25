import type { APIRequestContext, APIResponse, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { adminClientCall, adminIntegration } from "../admin-client-helpers";
import { inviteEditor, json, settings, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const visibilityKey = "default_content_visibility";
const tiersKey = "default_content_visibility_tiers";

function save(staff: APIRequestContext, visibility: string, tiers?: string[]) {
  const edits = [{ key: visibilityKey, value: visibility }];
  if (tiers) edits.push({ key: tiersKey, value: JSON.stringify(tiers) });
  return staff.put(settings, { data: { settings: edits } });
}

async function projection(response: APIResponse) {
  const { settings: rows } = await json(response, 200, "Read default content settings");
  return Object.fromEntries(
    rows.map(({ key, value }: { key: string; value: unknown }) => [key, value]),
  );
}

async function paidTier(staff: APIRequestContext) {
  const { tiers } = await json(await staff.get(admin + "tiers/?limit=all"), 200, "Available tiers");
  const tier: { id: string; name: string } | undefined = tiers.find(
    (tier: { type: string }) => tier.type === "paid",
  );
  assert(tier, "Expected a seeded paid tier");
  return tier;
}

test("Only permitted staff can change the default audience for new posts and pages", async () => {
  await withMemberPublication(
    async ({ page, password, origin, mailUrl, openViewer }) => {
      const { posts, contentKey } = await adminIntegration(page, origin, password, "Draft client");
      const owner = page.request;
      const editor = await openViewer();
      await inviteEditor(owner, editor, origin, mailUrl);
      const paid = await paidTier(owner);
      const selected = [paid.id];
      const reader = await openViewer();
      async function verify(mode: string, tiers: string[]) {
        const expected = { [visibilityKey]: mode, [tiersKey]: JSON.stringify(tiers) };
        expect(await projection(await owner.get(settings))).toMatchObject({
          ...expected,
          is_private: false,
          members_signup_access: "all",
        });
        const grouped = await projection(await owner.get(settings + "?group=members"));
        expect(grouped).toMatchObject(expected);
        expect(grouped).not.toHaveProperty("is_private");
        const site = await projection(await owner.get(settings + "?group=site"));
        const pub = await json(
          await reader.request.get("/ghost/api/content/settings/", { params: { key: contentKey } }),
          200,
          "Content settings",
        );
        for (const result of [site, pub.settings]) {
          expect(result).not.toHaveProperty(visibilityKey);
          expect(result).not.toHaveProperty(tiersKey);
        }
      }
      await verify("public", []);
      const saved = await save(owner, "tiers", selected);
      expect(saved.headers()["x-cache-invalidate"]).toBe("/*");
      expect(await projection(saved)).toMatchObject({
        [visibilityKey]: "tiers",
        [tiersKey]: JSON.stringify(selected),
      });
      await verify("tiers", selected);
      const refused = await json(
        await save(editor.request, "public", []),
        403,
        "An Editor cannot open access",
      );
      expect(refused.errors[0]).toMatchObject({
        type: "NoPermissionError",
        message: "Permission error, cannot edit setting.",
        context: "You do not have permission to edit settings",
      });
      await verify("tiers", selected);
      const clientDraft = await adminClientCall("Create through the Admin client", () =>
        posts.add({ title: "Client draft" }),
      );
      expect(clientDraft.visibility).toBe("tiers");
      for (const kind of ["posts", "pages"]) {
        const api = admin + kind + "/";
        const create = async (title: string, expected: string, visibility?: string) => {
          const response = await owner.post(api, { data: { [kind]: [{ title, visibility }] } });
          const [draft] = (await json(response, 201, title))[kind];
          expect(draft).toMatchObject({
            title,
            status: "draft",
            visibility: expected,
          });
          if (expected === "tiers")
            expect(draft.tiers.map(({ id }: { id: string }) => id)).toEqual(selected);
          return draft;
        };
        const inherited = await create("Member guide " + kind, "tiers");
        const override = await create("Public guide " + kind, "public", "public");
        expect((await save(owner, "members")).status()).toBe(200);
        await verify("members", selected);
        const next = await create("Next guide " + kind, "members");
        for (const draft of [inherited, override, next]) {
          const path = api + draft.id + "/";
          const edited = await owner.put(path, {
            data: { [kind]: [{ updated_at: draft.updated_at, title: "Edited " + draft.title }] },
          });
          for (const response of [edited, await owner.get(path)]) {
            const [copy] = (await json(response, 200, "Keep the original audience on title edits"))[
              kind
            ];
            expect(copy).toMatchObject({
              id: draft.id,
              visibility: draft.visibility,
              title: "Edited " + draft.title,
            });
            if (draft === inherited) {
              const ids = copy.tiers.map(({ id }: { id: string }) => id);
              expect(
                changed && kind === "pages" ? [] : ids,
                "Inherited tiers survive a page or post edit",
              ).toEqual(selected);
            }
          }
        }
        expect((await save(owner, "tiers")).status()).toBe(200);
      }
      expect((await save(owner, "invalid")).status()).toBe(200);
      await verify("invalid", selected);
      for (const kind of ["post", "page"]) {
        const resource = kind + "s";
        const res = await owner.post(admin + resource + "/", {
          data: { [resource]: [{ title: "Invalid audience " + kind }] },
        });
        const failure = await json(res, 500, "An unknown default cannot create a public draft");
        expect(failure.errors[0]).toMatchObject({
          type: "InternalServerError",
          code: "UNEXPECTED_ERROR",
          message: "Internal server error, cannot save " + kind + ".",
          context: "An unexpected error occurred, please try again.",
        });
      }
      expect((await save(owner, "public", [])).status()).toBe(200);
      await verify("public", []);
      const restored = await adminClientCall("Reread after restoring public access", () =>
        posts.read({ id: clientDraft.id }),
      );
      expect(restored.visibility).toBe("tiers");
    },
    { port: 2576 },
  );
});

async function editorAccess(page: Page) {
  const toggle = page.getByTestId("settings-menu-toggle");
  await toggle.waitFor();
  await expect.poll(() => toggle.isEnabled()).toBe(true);
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  const field = page.getByTestId("settings-visibility-select");
  await field.waitFor();
  return async () => (worker ? field.locator("option:checked").innerText() : field.innerText());
}

test("A new editor leaves the audience to the first save until the writer overrides it", async () => {
  await withMemberPublication(
    async ({ page, password }) => {
      await staffLogin(page, fixture.email, password);
      const tier = await paidTier(page.request);
      expect((await save(page.request, "tiers", [tier.id])).status()).toBe(200);
      await page.setViewportSize({ width: 1280, height: 800 });
      const url = "/ghost/#/editor/post/";
      async function capture(scene: string) {
        if (changed || process.env.PARITY_PRIVATE_SCREENSHOTS !== "1") return;
        await page.evaluate(() => document.fonts.ready.then(() => true));
        await page.screenshot({
          path:
            "test-results/default-access/" +
            (worker ? "worker" : "ghost") +
            "-editor-" +
            scene +
            ".png",
          animations: "disabled",
        });
      }
      const input = page.getByTestId("editor-title-input");
      function creation() {
        return page.waitForResponse(
          (r) => new URL(r.url()).pathname === admin + "posts/" && r.request().method() === "POST",
        );
      }
      await page.goto(url);
      const label = await editorAccess(page);
      await expect.poll(label).toBe("Specific tier(s)");
      if (worker)
        await expect
          .poll(() => page.getByRole("checkbox", { name: tier.name, exact: true }).isChecked())
          .toBe(true);
      else await page.getByRole("button", { name: "Remove " + tier.name, exact: true }).waitFor();
      await page.getByTestId("editor-body").getByRole("textbox").first().waitFor();
      await capture("tiers");
      // The publisher changes the default after the writer opens a blank draft.
      expect((await save(page.request, "paid")).status()).toBe(200);
      const first = creation();
      await input.fill("Harbor map");
      await input.press("ControlOrMeta+s");
      const response = await first;
      const sent = response.request().postDataJSON().posts[0];
      expect(sent).not.toHaveProperty("visibility");
      expect(sent).not.toHaveProperty("tiers");
      const [draft] = (await json(response, 201, "Server applies current default")).posts;
      expect(draft).toMatchObject({ visibility: "paid", status: "draft" });
      await expect.poll(label).toBe("Paid-members only");
      await page.getByText("Saving", { exact: true }).waitFor({ state: "hidden" });
      await capture("paid");
      // A second Admin load sees the external settings edit.
      await page.goto("about:blank");
      await page.goto(url);
      const secondLabel = await editorAccess(page);
      await expect.poll(secondLabel).toBe("Paid-members only");
      const second = creation();
      const field = page.getByTestId("settings-visibility-select");
      if (worker) await field.selectOption("public");
      else {
        await field.click();
        await page.getByRole("option", { name: "Public", exact: true }).click();
      }
      const overridden = await second;
      const submitted = overridden.request().postDataJSON().posts[0].visibility;
      expect(changed ? "paid" : submitted, "Override sent on first save").toBe("public");
      const [saved] = (await json(overridden, 201, "Public override")).posts;
      expect(saved).toMatchObject({ visibility: "public", status: "draft" });
      expect(saved.id).not.toBe(draft.id);
      const [reread] = (
        await json(await page.request.get(admin + "posts/" + saved.id + "/"), 200, "Saved override")
      ).posts;
      expect(reread.visibility).toBe("public");

      const extra = await page.request.post(admin + "tiers/", {
        data: {
          tiers: [
            { name: "Channel Pass", monthly_price: 800, yearly_price: 8000, currency: "usd" },
          ],
        },
      });
      const [channel] = (await json(extra, 201, "Create a second paid tier")).tiers;
      expect((await save(page.request, "tiers", [tier.id, channel.id])).status()).toBe(200);
      await page.goto("about:blank");
      await page.goto(url);
      await expect.poll(await editorAccess(page)).toBe("Specific tier(s)");
      const remove = (name: string) =>
        page.getByRole("button", { name: "Remove " + name, exact: true });
      const checkbox = (name: string) => page.getByRole("checkbox", { name, exact: true });
      for (const name of [tier.name, channel.name]) {
        if (worker) expect(await checkbox(name).isChecked()).toBe(true);
        else await remove(name).waitFor();
      }
      const third = creation();
      if (worker) await checkbox(channel.name).uncheck();
      else await remove(channel.name).click();
      const specific = await third;
      expect(specific.request().postDataJSON().posts[0]).toMatchObject({
        visibility: "tiers",
        tiers: [{ id: tier.id }],
      });
      const [selected] = (await json(specific, 201, "Changing only the tier list creates a draft"))
        .posts;
      const retained = await json(
        await page.request.get(admin + "posts/" + selected.id + "/"),
        200,
        "Read the tier-only draft",
      );
      // G15i remains open for this divergence. The pinned server restores
      // the second default tier even though its editor sent just one.
      for (const copy of [selected, retained.posts[0]]) {
        expect(copy).toMatchObject({ id: selected.id, visibility: "tiers", status: "draft" });
        const ids = copy.tiers.map(({ id }: { id: string }) => id);
        expect(ids.sort()).toEqual(worker ? [tier.id] : [tier.id, channel.id].sort());
      }
      const [untouched] = (
        await json(
          await page.request.get(admin + "posts/" + draft.id + "/"),
          200,
          "The first draft stays paid",
        )
      ).posts;
      expect(untouched.visibility).toBe("paid");
    },
    { port: 2578 },
  );
});

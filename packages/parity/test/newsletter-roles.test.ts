import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { inviteAuthor } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";

test("Authors and Editors can preview without receiving the member directory", async () => {
  await withMemberPublication(
    async ({ page, openViewer, origin, password, mailUrl }) => {
      const owner = page.request;
      expect(
        (
          await owner.post(admin + "session/", {
            data: { username: fixture.email, password },
          })
        ).status(),
      ).toBe(201);
      // Specific people requires more than the default paid tier.
      const tier = { name: "Harbor Pass", monthly_price: 800, yearly_price: 8000, currency: "usd" };
      expect((await owner.post(admin + "tiers/", { data: { tiers: [tier] } })).status()).toBe(201);
      if (!worker) {
        // Use the same loopback billing fixture as the paid preview comparison.
        expect(
          (
            await owner.put(admin + "settings/", {
              data: {
                settings: [
                  { key: "stripe_secret_key", value: "sk_test_parity" },
                  { key: "stripe_publishable_key", value: "pk_test_parity" },
                ],
              },
            })
          ).status(),
        ).toBe(200);
      }
      const { settings } = await (await owner.get(admin + "settings/")).json();
      expect(settings).toContainEqual(
        expect.objectContaining({ key: "paid_members_enabled", value: true }),
      );
      const staff = await openViewer();
      const author = await inviteAuthor(page, staff, mailUrl, origin);
      const directory = await staff.request.get(admin + "newsletters/?limit=all");
      expect(directory.status()).toBe(200);
      const [newsletter] = (await directory.json()).newsletters;
      // Preserve the Worker's existing management boundary even with an explicit projection.
      async function checkUncountedDirectory() {
        const response = await staff.request.get(admin + "newsletters/", {
          params: {
            include: "count.members,count.active_members,count.posts",
            fields: "slug,count",
          },
        });
        expect(response.status()).toBe(200);
        expect((await response.json()).newsletters).toEqual([{ slug: newsletter.slug }]);
      }
      if (worker) await checkUncountedDirectory();
      const filter = "newsletters.slug:'" + newsletter.slug + "'+email_disabled:0+(status:free)";
      const count = () => staff.request.get(admin + "members/", { params: { filter, limit: 1 } });
      expect((await count()).status()).toBe(403);
      const { root } = JSON.parse(content(fixture.body).lexical);
      root.children[0].children.push({
        type: "link",
        version: 1,
        url: "pier/?a=1&b=2#map",
        children: [{ ...root.children[0].children[0], text: "Pier map", format: 2 }],
      });
      const draft = await owner.post(admin + "posts/", {
        data: {
          posts: [
            {
              title: fixture.title,
              lexical: JSON.stringify({ root }),
              authors: [{ id: author.id }],
            },
          ],
        },
      });
      expect(draft.status()).toBe(201);
      const [post] = (await draft.json()).posts;
      const path = admin + "email_previews/posts/" + post.id + "/";
      const preview = await staff.request.get(path);
      expect(preview.status()).toBe(200);
      const [email] = (await preview.json()).email_previews;
      expect(email.subject).toBe(post.title);
      expect(email.html).toContain("<em>Pier map</em>");
      const url = new URL("pier/?a=1&b=2#map", post.url).href;
      expect(email.plaintext).toContain("Pier map [" + url + "]");
      expect(email.html).toContain(url.replaceAll("&", "&amp;"));
      for (const [query, code] of [
        ["?member_tier=a&member_tier=b", 422],
        ["?memberSegment=unknown", 422],
        ["?newsletter=missing", 404],
        ["?fields=invalid", 422],
      ] as const) {
        const response = await staff.request.get(path + query);
        expect(response.status(), query).toBe(code);
        expect(await response.text()).not.toContain(fixture.body);
      }

      const { roles }: { roles: { id: string; name: string }[] } = await (
        await owner.get(admin + "roles/")
      ).json();
      const editor = roles.find(({ name }) => name === "Editor");
      assert(editor);
      expect(
        (
          await owner.put(admin + "users/" + author.id + "/", {
            data: { users: [{ roles: [{ id: editor.id }] }] },
          })
        ).status(),
      ).toBe(200);
      const profile = await staff.request.get(admin + "users/me/?include=roles");
      expect(profile.status()).toBe(200);
      expect((await profile.json()).users[0].roles).toMatchObject([{ name: "Editor" }]);
      if (worker) await checkUncountedDirectory();
      const denied = await count();
      expect(changed ? 200 : denied.status(), "Editor cannot list newsletter recipients").toBe(403);
      expect((await denied.json()).errors[0].type).toBe("NoPermissionError");

      const memberReads: string[] = [];
      staff.on("request", (request) => {
        if (new URL(request.url()).pathname === admin + "members/")
          memberReads.push(request.method());
      });
      await staff.route("https://fonts.bunny.net/css?**", (route) =>
        route.fulfill({ contentType: "text/css", body: "" }),
      );
      await staff.goto("/ghost/#/editor/post/" + post.id);
      await staff.getByRole("button", { name: "Preview", exact: true }).click();
      const modal = staff.getByTestId("post-preview-modal");
      await modal.getByRole("tab", { name: "Email" }).click();
      const frame = modal.getByTestId("post-preview-email-frame").contentFrame();
      await frame.getByRole("link", { name: "Pier map" }).waitFor();
      expect(await frame.getByRole("link", { name: "Pier map" }).getAttribute("href")).toBe(url);
      await modal.getByRole("button", { name: /^Close/ }).click();
      await staff.getByRole("button", { name: "Publish", exact: true }).click();
      if (!worker) {
        const mode = staff.getByTestId("publish-setting-publish-type");
        await mode.getByRole("button").click();
        await mode.getByRole("radio", { name: "Publish and email" }).click();
      }
      const recipients = staff.getByTestId("publish-setting-email-recipients");
      await recipients.getByRole("button").first().click();
      const free = staff.getByTestId("publish-recipient-free");
      await free.waitFor();
      await free.uncheck();
      await free.check();
      expect(await free.isChecked()).toBe(true);
      await staff.getByTestId("publish-recipient-paid").waitFor();
      if (worker) {
        // Admin returns all computed tiers for a public post. Opting into
        // specific recipients must not silently select that whole list.
        await free.uncheck();
        await staff.getByTestId("publish-recipient-paid").uncheck();
        await staff.getByTestId("publish-recipient-specific").check();
        const selection = staff.getByTestId("publish-recipient-segments");
        await selection.getByRole("combobox").waitFor();
        expect(await selection.getByRole("button", { name: /^Remove / }).count()).toBe(0);
        await recipients.getByText("Not sent as newsletter", { exact: true }).waitFor();
      }
      expect(memberReads).toEqual([]);
    },
    { port: 2510, bulkMail: true, stripeSecret: "parity-fixture" },
  );
});

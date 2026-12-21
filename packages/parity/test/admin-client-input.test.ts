import { assert, expect, test } from "vitest";
import { adminClientCall, adminIntegration, type PostInput } from "../admin-client-helpers";
import { admin, withMemberPublication, worker } from "../member-helpers";

test("Admin client imports paragraphs, selects formats and round-trips a draft without losing its slug", async () => {
  await withMemberPublication(
    async ({ page, origin, password }) => {
      const staff = page.request;
      const { posts } = await adminIntegration(page, origin, password, "Harbor bulletin");
      const html = "<p>The ferry is on time.</p><p>Use the east pier.</p>";
      const draft = await adminClientCall("Import HTML", () =>
        posts.add({ title: "Ferry bulletin", html }, { source: "html" }),
      );
      const { id, slug, updated_at } = draft;
      expect(slug).toBe("ferry-bulletin");
      expect(draft).toHaveProperty("mobiledoc", null);
      expect(draft).not.toHaveProperty("html");
      assert(typeof draft.lexical === "string", "HTML import returns the saved Lexical document");
      expect(JSON.parse(draft.lexical).root.children).toMatchObject([
        { type: "paragraph", children: [{ type: "extended-text", text: "The ferry is on time." }] },
        { type: "paragraph", children: [{ type: "extended-text", text: "Use the east pier." }] },
      ]);

      const title = "Afternoon departures";
      const revised = await adminClientCall("Request only HTML when updating the title", () =>
        posts.edit(
          {
            id,
            title,
            updated_at: updated_at.replace("Z", "+00:00"),
          },
          { formats: "html" },
        ),
      );
      expect(revised).toMatchObject({ id, slug, title, html });
      expect(revised).not.toHaveProperty("lexical");
      expect(revised).not.toHaveProperty("mobiledoc");
      const replacement = "<p>Use the west pier instead.</p>";
      const current = await adminClientCall("Replace the imported HTML", () =>
        posts.edit(
          { id, html: replacement, updated_at: revised.updated_at },
          { source: "html", formats: ["lexical", "html"] },
        ),
      );
      expect(current).toMatchObject({ id, slug, title, html: replacement });
      assert(typeof current.lexical === "string", "Requested Lexical returned with HTML");
      const published = await adminClientCall("Publish the round-tripped post", () =>
        posts.edit({ ...current, status: "published" }),
      );
      expect(published).toMatchObject({ slug, status: "published", lexical: current.lexical });
      const result = await adminClientCall("Browse by slug with HTML projection", () =>
        posts.browse({ filter: "slug:" + slug, formats: "html" }),
      );
      expect(result).toHaveLength(1);
      const projected = { ...result[0] };
      if (import.meta.env.MODE === "changed") delete projected.html;
      expect(projected.html, "Requested HTML in the browse projection").toBe(replacement);
      expect(projected).toMatchObject({ id, slug, title });
      expect(projected).not.toHaveProperty("lexical");
      const plain = await adminClientCall("Read the plain text without HTML", () =>
        posts.read({ id }, { formats: "plaintext" }),
      );
      expect(plain).toMatchObject({ id, plaintext: "Use the west pier instead." });
      expect(plain).not.toHaveProperty("html");
      expect(plain).not.toHaveProperty("lexical");
      const listing = await adminClientCall("Browse the plain text without HTML", () =>
        posts.browse({ filter: "slug:" + slug, formats: "plaintext" }),
      );
      expect(listing[0]).toMatchObject({ id, plaintext: "Use the west pier instead." });
      expect(listing[0]).not.toHaveProperty("html");
      const pageBody = await (await fetch(origin + "/" + slug + "/")).text();
      expect(pageBody.includes(replacement), "Public page shows the replacement paragraph").toBe(
        true,
      );
      expect(pageBody.includes("Use the east pier."), "Public page omits the old pier").toBe(false);

      const invalid = async (input: PostInput, property: string, keyword?: string) => {
        let rejected: unknown;
        try {
          await posts.add(input);
        } catch (cause) {
          rejected = cause;
        }
        assert(rejected instanceof Error, "The SDK rejects invalid post input");
        const error = rejected as Error & { property?: string; details?: { keyword: string }[] };
        expect(error.name === "ValidationError", "Invalid input error name").toBe(true);
        expect(error.property === property, "Invalid input error property").toBe(true);
        expect(error.details?.[0]?.keyword === keyword, "Invalid input validation keyword").toBe(
          true,
        );
      };
      await invalid({ slug: "missing-title" }, "0", "required");
      await invalid({ title: "Unknown status", status: "hidden" }, "status", "enum");
      await invalid({ title: "Broken document", lexical: "{" }, "lexical", "format");
      await invalid(
        { title: "Two documents", lexical: current.lexical, mobiledoc: "{}" },
        "lexical",
        undefined,
      );
      if (worker) {
        // The Worker supports only plain paragraphs. It must refuse the entire change.
        const failed = await staff.put(admin + "posts/" + id + "/?source=html", {
          data: { posts: [{ updated_at: published.updated_at, html: html + "<table></table>" }] },
        });
        expect(failed.status()).toBe(422);
      }
      const fresh = await adminClientCall("Read the saved HTML", () =>
        posts.read({ id }, { formats: "html" }),
      );
      expect(fresh).toMatchObject({ html: replacement, updated_at: published.updated_at });
      const cleared = await adminClientCall("Clear the saved body explicitly", () =>
        posts.edit(
          { id, updated_at: fresh.updated_at, lexical: null },
          { formats: "lexical,html" },
        ),
      );
      expect(cleared.html).toBeNull();
      assert(typeof cleared.lexical === "string", "Cleared posts still have an editable document");
      expect(JSON.parse(cleared.lexical).root.children).toMatchObject([
        { type: "paragraph", children: [] },
      ]);
      const reopened = await adminClientCall("Reopen the cleared document", () =>
        posts.read({ id }),
      );
      expect(reopened.lexical).toBe(cleared.lexical);
      const live = await fetch(origin + "/" + slug + "/", { redirect: "manual" });
      expect(live.status).toBe(200);
      const body = await live.text();
      expect(body.includes(title), "Clearing the body keeps the published title").toBe(true);
      expect(body.includes("Use the west pier instead."), "The old text is no longer public").toBe(
        false,
      );
    },
    { port: 2536 },
  );
});

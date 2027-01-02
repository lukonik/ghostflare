import type { APIResponse } from "playwright";
import { expect, test } from "vitest";
import { inviteAuthor } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication } from "../member-helpers";

const tiers = admin + "tiers/";
const initial = {
  name: "Bay Journal",
  description: "Weekly reports",
  benefits: ["Archive", "Sunday edition"],
  currency: "USD",
  monthly_price: 800,
  yearly_price: 8000,
  trial_days: 7,
};

test("An Owner clears a tier trial without changing its pricing or access", async () => {
  await withMemberPublication(
    async ({ page, password, openViewer, mailUrl, origin }) => {
      const owner = page.request;
      const author = await openViewer();
      const guest = await openViewer();
      const login = await owner.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(login.status()).toBe(201);
      await inviteAuthor(page, author, mailUrl, origin);
      const created = await owner.post(tiers, { data: { tiers: [initial] } });
      const mode = import.meta.env.MODE;
      const name = "Bay News";

      async function readTier(response: APIResponse, status: number, label: string, read = false) {
        expect(response.status(), label).toBe(status);
        expect(response.headers()["content-type"], label).toContain("application/json");
        expect(response.headers()["x-cache-invalidate"], label).toBe(read ? undefined : "/*");
        const body = await response.json();
        expect(Object.keys(body), label).toEqual(["tiers"]);
        expect(body.tiers, label).toHaveLength(1);
        return body.tiers[0];
      }

      const saved = await readTier(created, 201, "Create tier");
      expect(typeof saved.id === "string" && !!saved.id).toBe(true);
      const path = tiers + saved.id + "/";
      const stable = {
        ...initial,
        id: saved.id,
        slug: "bay-journal",
        type: "paid",
        active: true,
        visibility: "public",
        welcome_page_url: null,
      };
      expect(saved).toMatchObject(stable);

      async function reopen(label: string, days: number) {
        const result = await readTier(await owner.get(path, { maxRedirects: 0 }), 200, label, true);
        const copy = { ...result };
        if (label === "Saved trial after null" && mode === "changed-trial") copy.trial_days = 7;
        expect(copy, label).toMatchObject({ ...stable, name, trial_days: days });
      }

      async function edit(fields: object, days: number, label: string) {
        const response = await owner.put(path, { data: { tiers: [fields] }, maxRedirects: 0 });
        const result = await readTier(response, 200, label);
        expect(result, label).toMatchObject({ ...stable, name, trial_days: days });
      }

      await edit({ name }, 7, "Omitting trial days");
      await reopen("Saved trial after rename", 7);
      const clear = { data: { tiers: [{ trial_days: null }] }, maxRedirects: 0 };
      for (const [role, client] of [
        ["Author", author.request],
        ["Guest", guest.request],
      ] as const) {
        const denied = await client.put(path, clear);
        const body = await denied.json();
        const result = { status: denied.status(), type: body.errors?.[0]?.type };
        if (role === "Author" && mode === "changed-denied") result.status = 200;
        expect(result, role + " trial refusal").toEqual({ status: 403, type: "NoPermissionError" });
        expect(denied.headers()["x-cache-invalidate"]).toBeUndefined();
        expect(Object.keys(body)).toEqual(["errors"]);
        expect(body.errors).toHaveLength(1);
        await reopen(role + " preserved seven", 7);
      }
      await edit({ trial_days: null }, 0, "Clear trial with null");
      await reopen("Saved trial after null", 0);
      await edit({ trial_days: 7 }, 7, "Restore seven days");
      await reopen("Saved trial before zero", 7);
      await edit({ trial_days: 0 }, 0, "Clear trial with zero");
      await reopen("Saved trial after zero", 0);
    },
    { port: 28461 },
  );
});

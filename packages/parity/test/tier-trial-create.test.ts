import type { APIResponse } from "playwright";
import { expect, test } from "vitest";
import { inviteAuthor } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const tiers = admin + "tiers/";
const mode = import.meta.env.MODE;

async function observe(response: APIResponse) {
  const headers = response.headers();
  expect(headers["content-type"]).toContain("application/json");
  return {
    status: response.status(),
    invalidation: headers["x-cache-invalidate"],
    body: await response.json(),
  };
}

test("Creating unconnected tiers preserves the trial on each distinct tier", async () => {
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

      async function directory() {
        const result = await observe(await owner.get(tiers, { maxRedirects: 0 }));
        expect(result.status).toBe(200);
        expect(result.invalidation).toBeUndefined();
        expect(result.body.meta.pagination.total).toBe(result.body.tiers.length);
        return result.body.tiers as { id: string }[];
      }

      const original = await directory();
      const expected = new Map(original.map((tier) => [tier.id, tier]));
      expect(expected.size).toBeGreaterThan(0);
      async function checkDirectory(label: string) {
        const rows = await directory();
        expect(rows, label).toHaveLength(expected.size);
        for (const [id, fields] of expected) {
          expect(
            rows.find((row) => row.id === id),
            label,
          ).toMatchObject(fields);
        }
      }

      for (const [label, trial, days] of [
        ["Omitted", {}, 0],
        ["Zero", { trial_days: 0 }, 0],
        ["Seven", { trial_days: 7 }, 7],
        ["Null", { trial_days: null }, 0],
      ] as const) {
        const fields = {
          name: "Journal " + label,
          description: "Weekly reports",
          benefits: ["Archive " + label, "Sunday edition"],
          currency: "USD",
          monthly_price: 800,
          yearly_price: 8000,
        };
        const options = { data: { tiers: [{ ...fields, ...trial }] }, maxRedirects: 0 };
        for (const [role, client] of [
          ["Author", author.request],
          ["Guest", guest.request],
        ] as const) {
          const denied = await observe(await client.post(tiers, options));
          expect(denied.status, role + " " + label).toBe(403);
          expect(denied.invalidation).toBeUndefined();
          expect(denied.body.errors).toHaveLength(1);
          expect(denied.body.errors[0]).toMatchObject({
            type: "NoPermissionError",
            message:
              role === "Guest" ? "Authorization failed" : "Permission error, cannot save tier.",
            context:
              role === "Guest"
                ? "Unable to determine the authenticated user or integration. Check that cookies are being passed through if using session authentication."
                : "You do not have permission to add products",
          });
          await checkDirectory(role + " refused " + label);
        }
        const created = await observe(await owner.post(tiers, options));
        const copy = { ...created };
        if (label === "Zero" && mode === "changed-create") copy.status = 422;
        if (label === "Null" && worker && mode !== "strict") {
          expect(copy.status, label + " creation").toBe(422);
          expect(copy.invalidation).toBeUndefined();
          expect(copy.body.errors).toHaveLength(1);
          expect(copy.body.errors[0]).toMatchObject({
            type: "ValidationError",
            message: "Validation error, cannot save tier.",
            context: null,
          });
          await checkDirectory("Owner rejected null");
          continue;
        }
        expect(copy.status, label + " creation").toBe(201);
        expect(created.invalidation).toBe("/*");
        expect(Object.keys(created.body)).toEqual(["tiers"]);
        expect(created.body.tiers).toHaveLength(1);
        const tier = created.body.tiers[0];
        expect(tier.id).toEqual(expect.any(String));
        expect(tier.id).not.toBe("");
        expect(expected.has(tier.id)).toBe(false);
        const stable = {
          ...fields,
          id: tier.id,
          type: "paid",
          active: true,
          visibility: "public",
          trial_days: days,
        };
        expect(tier, label + " response").toMatchObject(stable);
        const read = await observe(await owner.get(tiers + tier.id + "/", { maxRedirects: 0 }));
        expect(read.status).toBe(200);
        expect(read.invalidation).toBeUndefined();
        expect(Object.keys(read.body)).toEqual(["tiers"]);
        expect(read.body.tiers).toHaveLength(1);
        const saved = { ...read.body.tiers[0] };
        if (label === "Seven" && mode === "changed-saved") saved.trial_days = "7";
        expect(saved, label + " saved trial").toMatchObject(stable);
        expected.set(tier.id, stable);
        await checkDirectory(label + " accepted");
      }
    },
    { port: 28379 },
  );
});

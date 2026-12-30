import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { APIResponse } from "playwright";
import { expect, test } from "vitest";
import { adminClientCall } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const upgrades = admin + "upgrades/";
const cache =
  "no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0";

function checkHeaders(response: APIResponse, label: string) {
  expect(response.headers()["content-type"], label).toContain("application/json");
  expect(response.headers()["cache-control"], label).toBe(cache);
}

test("The default upgrade adapter stays unsupported across repeated unknown job reads", async () => {
  await withMemberPublication(
    async ({ page, password, owner, openViewer }) => {
      const staff = page.request;
      const guest = (await openViewer()).request;
      const login = await adminClientCall("Owner login", () =>
        staff.post(admin + "session/", {
          data: { username: fixture.email, password },
          maxRedirects: 0,
        }),
      );
      expect(login.status()).toBe(201);

      async function confirmOwner() {
        const response = await staff.get(admin + "users/me/?include=roles", { maxRedirects: 0 });
        expect(response.status()).toBe(200);
        const { users } = await response.json();
        expect(users).toHaveLength(1);
        expect(users[0].id === owner.id && users[0].email === fixture.email).toBe(true);
        expect(users[0].roles.map((role: { name: string }) => role.name)).toEqual(["Owner"]);
      }

      const id = randomUUID();
      const job = upgrades + id + "/";
      const mode = import.meta.env.MODE;
      async function compare(path: string, label: string, change?: string) {
        const response = await staff.get(path, { maxRedirects: 0 });
        // Measure the absent Worker routes separately from a configured adapter.
        if (worker && mode.startsWith("diagnostic")) {
          const missing = { status: response.status(), size: (await response.body()).length };
          if (change && mode === "diagnostic-" + change) missing.status = 200;
          expect(missing, label).toEqual({ status: 404, size: 0 });
          expect(response.headers()["cache-control"], label).toBeUndefined();
          expect(response.headers()["content-type"], label).toBeUndefined();
          return;
        }
        expect.soft(response.status(), label).toBe(200);
        if (response.status() !== 200) return;
        checkHeaders(response, label);
        const copy = await response.json();
        if (change && mode === change) {
          if (path === upgrades) copy.upgrades[0].supported = true;
          else copy.upgrades[0].state = "completed";
        }
        const expected =
          path === upgrades
            ? { supported: false, reason: "not-configured" }
            : { id, state: "unknown" };
        expect(isDeepStrictEqual(copy, { upgrades: [expected] }), label).toBe(true);
      }

      await confirmOwner();
      await compare(upgrades, "Default upgrade status", "changed-status");
      await compare(job, "Unknown job", "changed-job");
      await compare(job, "Repeated unknown job");
      await compare(upgrades, "Unchanged upgrade status");
      for (const path of [upgrades, job]) {
        const response = await guest.get(path, { maxRedirects: 0 });
        expect(response.status(), "Guest denial").toBe(403);
        checkHeaders(response, "Guest denial");
        const body = await response.json();
        expect(Object.keys(body)).toEqual(["errors"]);
        expect(body.errors).toHaveLength(1);
        expect(body.errors[0].type).toBe("NoPermissionError");
        const raw = await response.text();
        for (const value of [id, owner.id, fixture.email, fixture.name, '"users"', '"upgrades"']) {
          expect(raw.includes(value), "Private upgrade or staff data").toBe(false);
        }
      }
      await confirmOwner();
    },
    { port: 28183 },
  );
});

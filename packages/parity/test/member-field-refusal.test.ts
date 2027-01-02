import { isDeepStrictEqual } from "node:util";
import type { APIResponse } from "playwright";
import { expect, test } from "vitest";
import { adminClientCall } from "../admin-client-helpers";
import { staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, followLink, requestLink, withMemberPublication, worker } from "../member-helpers";

const mode = import.meta.env.MODE;
const profile = "/members/api/member/";
const fields = "metafields/custom/";
const email = "reader@example.test";
const openValue = "Seaglass";
const hiddenValue = "Foxtrot";
const hiddenName = "Dock assignment";
const attempted = "Marigold";
const unknown = "missing_key";
const noFollow = { maxRedirects: 0 };

async function read(response: APIResponse) {
  return adminClientCall("Private member JSON", () => response.json());
}

test("A closed member field and an unknown field give the same refusal and preserve both views", async () => {
  await withMemberPublication(
    async ({ page, password, openViewer, mailUrl, origin }) => {
      const reader = await openViewer();
      const visitor = (await openViewer()).request;
      const staff = page.request;
      const member = reader.request;
      await page.goto("/");
      await staffLogin(page, fixture.email, password);
      const created = await staff.post(admin + "members/", {
        ...noFollow,
        data: { members: [{ email, name: "Quay Reader" }] },
      });
      expect(created.status()).toBe(201);
      const id = (await read(created)).members[0].id;
      const record = admin + "members/" + id + "/";
      await reader.goto("/");
      await requestLink(reader, "signin", email);
      await followLink(reader, mailUrl, "signin", 1, email);
      const account = await member.get(profile, noFollow);
      expect(account.status()).toBe(200);
      expect((await read(account)).email === email, "Reader session").toBe(true);
      const session = { visitor: (await visitor.get(profile, noFollow)).status() };
      if (mode === "changed-guest") session.visitor = 200;
      expect(session, "Anonymous profile").toEqual({ visitor: 204 });

      async function define(name: string, access: string) {
        return staff.post(admin + "members/" + fields, {
          ...noFollow,
          data: { members_metafields: [{ name, type: "short_text", access: { member: access } }] },
        });
      }
      const writable = await define("Fleet colour", "write");
      const closed = await define(hiddenName, "none");
      const guest = await visitor.get(profile + fields, noFollow);
      const offered = await member.get(profile + fields, noFollow);
      const setup = {
        writable: writable.status(),
        closed: closed.status(),
        guest: guest.status(),
        offered: offered.status(),
      };
      // The Worker currently lacks both field routes. Run --mode strict for Ghost expectations.
      const missing = worker && mode !== "strict";
      if (mode === "changed-setup") setup.closed = setup.closed === 201 ? 404 : 201;
      expect(setup, "Field setup").toEqual(
        missing
          ? { writable: 404, closed: 404, guest: 404, offered: 404 }
          : { writable: 201, closed: 201, guest: 401, offered: 200 },
      );
      if (missing) {
        for (const response of [writable, closed, guest, offered]) {
          expect((await response.body()).length === 0, "Missing field route").toBe(true);
        }
        return;
      }
      const anonymous = await read(guest);
      const denial = anonymous.errors[0];
      expect(
        anonymous.errors.length === 1 &&
          denial.type === "UnauthorizedError" &&
          denial.message === "You must be signed in to do this.",
        "Anonymous access",
      ).toBe(true);
      async function keyOf(response: APIResponse, access: string) {
        const [field] = (await read(response)).members_metafields;
        expect(
          field.access.member === access &&
            field.type === "short_text" &&
            field.namespace === "custom" &&
            typeof field.key === "string" &&
            !!field.key,
        ).toBe(true);
        return field.key as string;
      }
      const visibleKey = await keyOf(writable, "write");
      const closedKey = await keyOf(closed, "none");
      expect(new Set([visibleKey, closedKey, unknown]).size).toBe(3);
      expect(
        [hiddenName, closedKey, hiddenValue, email, id].some((value) =>
          JSON.stringify(anonymous).includes(value),
        ),
        "Anonymous disclosure",
      ).toBe(false);
      const values = { [visibleKey]: openValue, [closedKey]: hiddenValue };
      const update = await staff.put(record, {
        ...noFollow,
        data: { members: [{ metafields: { custom: values } }] },
      });
      expect(update.status()).toBe(200);
      async function reread() {
        const saved = await staff.get(record, noFollow);
        const fresh = await member.get(profile, noFollow);
        const list = await member.get(profile + fields, noFollow);
        expect([saved.status(), fresh.status(), list.status()]).toEqual([200, 200, 200]);
        const row = (await read(saved)).members[0];
        expect(
          row.id === id && row.email === email && isDeepStrictEqual(row.metafields.custom, values),
          "Staff projection",
        ).toBe(true);
        const own = await read(fresh);
        const definitions = await read(list);
        const [field] = definitions.members_metafields;
        expect(
          definitions.members_metafields.length === 1 &&
            field.key === visibleKey &&
            field.type === "short_text" &&
            field.namespace === "custom",
          "Offered fields",
        ).toBe(true);
        expect(
          own.email === email &&
            isDeepStrictEqual(own.metafields, { custom: { [visibleKey]: openValue } }),
          "Member projection",
        ).toBe(true);
        const seen = JSON.stringify([definitions, own]);
        expect(
          [hiddenName, closedKey, hiddenValue, attempted, unknown].some((value) =>
            seen.includes(value),
          ),
          "Private member fields",
        ).toBe(false);
      }
      await reread();
      for (const key of [closedKey, unknown]) {
        const response = await member.put(profile, {
          ...noFollow,
          headers: { Origin: origin },
          data: { metafields: { custom: { [key]: attempted } } },
        });
        expect(response.status()).toBe(422);
        const result = await read(response);
        const error = result.errors[0];
        expect(result.errors.length === 1 && error.type === "ValidationError", "Error type").toBe(
          true,
        );
        expect(
          error.message === "Unknown custom field: custom." + key &&
            error.property === "metafields.custom." + key,
          "Unknown key",
        ).toBe(true);
        const text = JSON.stringify(result);
        expect(
          [
            hiddenName,
            hiddenValue,
            attempted,
            openValue,
            visibleKey,
            email,
            id,
            key === closedKey ? unknown : closedKey,
          ].some((value) => text.includes(value)),
          "Private refusal",
        ).toBe(false);
        await reread();
      }
    },
    { port: 28157 },
  );
});

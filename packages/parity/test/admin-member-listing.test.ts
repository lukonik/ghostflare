import { isDeepStrictEqual } from "node:util";
import type { APIRequestContext } from "playwright";
import { expect, test } from "vitest";
import { adminClientCall, checkedAdminJson } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication } from "../member-helpers";

const path = admin + "members/";
const changed = import.meta.env.MODE === "changed";
type Member = {
  id: string;
  email: string;
  status: string;
  comped: boolean;
  subscribed: boolean;
  newsletters: { id: string }[];
};
type Listing = { members: Member[]; meta: { pagination: { total: number } } };

function row({ id, email, status, comped, subscribed, newsletters }: Member) {
  return {
    id,
    email,
    status,
    comped,
    subscribed,
    newsletters: newsletters.map(({ id }) => ({ id })),
  };
}

async function compare(owner: APIRequestContext) {
  const {
    newsletters: [newsletter],
  } = await checkedAdminJson<{ newsletters: { id: string }[] }>("Default newsletter", 200, () =>
    owner.get(admin + "newsletters/"),
  );
  const tier = { name: "Quay", currency: "usd", monthly_price: 800, yearly_price: 8000 };
  const {
    tiers: [{ id: tierId }],
  } = await checkedAdminJson<{ tiers: { id: string }[] }>("Create local tier", 201, () =>
    owner.post(admin + "tiers/", { data: { tiers: [tier] } }),
  );
  async function add(address: string, subscribed: boolean, comped: boolean) {
    const email = address + "@example.test";
    const newsletters = subscribed ? [{ id: newsletter.id }] : [];
    const {
      members: [{ id }],
    } = await checkedAdminJson<{ members: Member[] }>("Create reader", 201, () =>
      owner.post(path, { data: { members: [{ email, newsletters }] } }),
    );
    if (comped)
      await checkedAdminJson("Grant complimentary access", 200, () =>
        owner.put(path + id + "/", { data: { members: [{ email, tiers: [{ id: tierId }] }] } }),
      );
    return { id, email, newsletters, subscribed, comped, status: comped ? "comped" : "free" };
  }

  // Creation order differs from both address orders. Neither status implies a subscription.
  const c = await add("cove", false, false);
  const b = await add("brook", true, true);
  const a = await add("anchor", true, false);
  const d = await add("deep-cove", false, true);
  const all = [a, b, c, d];

  async function profiles() {
    const results = [];
    for (const expected of all) {
      const {
        members: [saved],
      } = await checkedAdminJson<{ members: Member[] }>("Reopen reader", 200, () =>
        owner.get(path + expected.id + "/?include=tiers"),
      );
      expect(row(saved)).toEqual(expected);
      results.push(saved);
    }
    return results;
  }

  async function pages(filter: string, ascending: Member[], limit = 1, search = "") {
    for (const order of ["email asc", "email desc"]) {
      const rows = order === "email asc" ? ascending : [...ascending].reverse();
      const pageCount = Math.max(1, Math.ceil(rows.length / limit));
      for (let page = 1; page <= pageCount; page++) {
        const params = {
          ...(filter && { filter }),
          ...(search && { search }),
          order,
          limit: String(limit),
          page: String(page),
        };
        const label = JSON.stringify(params);
        const response = await adminClientCall(label, () => owner.get(path, { params }));
        expect.soft(response.status(), label).toBe(200);
        if (response.status() !== 200) continue;
        expect(response.headers()["x-cache-invalidate"], label).toBeUndefined();
        const { members, meta } = (await response.json()) as Listing;
        const actual = members.map(row);
        const pagination = { ...meta.pagination };
        if (changed && !filter && limit === 1 && order === "email desc" && page === 2)
          actual[0] = a;
        if (changed && search && order === "email asc" && page === 1 && d.comped) {
          if (filter === "status:-paid") actual[0] = a;
          if (filter === "status:-comped") pagination.total++;
        }
        if (
          changed &&
          filter === "status:comped" &&
          !search &&
          rows.length === 2 &&
          order === "email asc" &&
          page === 1
        )
          pagination.total++;
        expect.soft(actual, label + " rows").toEqual(rows.slice((page - 1) * limit, page * limit));
        expect.soft(pagination, label + " pagination").toEqual({
          page,
          pages: pageCount,
          limit,
          total: rows.length,
          prev: page > 1 ? page - 1 : null,
          next: page < pageCount ? page + 1 : null,
        });
      }
    }
  }

  const before = await profiles();
  await pages("", all);
  await pages("", all, 2);
  await pages("status:free", [a, c]);
  await pages("status:comped", [b, d]);
  await pages("status:-free", [b, d]);
  await pages("status:paid", []);
  await pages("status:comped", [d], 1, "COVE");
  await pages("status:-paid", all, 2);
  await pages("status:-paid", [c, d], 1, "COVE");
  await pages("status:-comped", [a, c]);
  await pages("status:-comped", [c], 1, "COVE");
  // Avoid printing complete member responses, including unsubscribe links, in a failure.
  expect(isDeepStrictEqual(await profiles(), before), "Reads preserved profiles and grants").toBe(
    true,
  );

  await checkedAdminJson("Revoke one grant", 200, () =>
    owner.put(path + d.id + "/", { data: { members: [{ email: d.email, tiers: [] }] } }),
  );
  d.status = "free";
  d.comped = false;
  const revoked = await profiles();
  await pages("status:free", [a, c, d]);
  await pages("status:comped", [b]);
  await pages("status:-free", [b]);
  await pages("status:comped", [], 1, "COVE");
  await pages("status:-paid", all, 2);
  await pages("status:-paid", [c, d], 1, "COVE");
  await pages("status:-comped", [a, c, d]);
  await pages("status:-comped", [c, d], 1, "COVE");
  expect(isDeepStrictEqual(await profiles(), revoked), "Reads preserved revoked access").toBe(true);
}

test("Owner member listings filter by status before paging in email order, including after revocation", async () => {
  await withMemberPublication(
    async ({ page, read, password }) => {
      const owner = page.request;
      const session = await adminClientCall("Owner sign in", () =>
        owner.post(admin + "session/", { data: { username: fixture.email, password } }),
      );
      expect(session.status()).toBe(201);
      for (const status of ["free", "-paid", "-comped"]) {
        const guest = await read(path + "?filter=status:" + status + "&order=email%20asc");
        expect(guest.status).toBe(403);
        expect(JSON.parse(await guest.text())).toMatchObject({
          errors: [{ type: "NoPermissionError" }],
        });
      }
      await compare(owner);
    },
    { port: 28283, complimentaryTiers: true },
  );
});

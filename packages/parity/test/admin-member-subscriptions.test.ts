import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { request, type APIRequestContext } from "playwright";
import { expect, test } from "vitest";
import { adminClientCall, checkedAdminJson } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin } from "../member-helpers";
import { disposableGhost } from "../target";
import { workerPublication } from "../worker-target";

const path = admin + "members/";
const changed = import.meta.env.MODE === "changed";
const seed = `INSERT INTO newsletters
  (id, uuid, name, slug, status, sort_order, created_at, updated_at) VALUES
  ('000000000000000000000001','00000000-0000-4000-8000-000000000001',
   'Anchor','anchor','active',1,'2024-01-01','2024-01-01')`;

type Member = {
  id: string;
  email: string;
  subscribed: boolean;
  newsletters: { id: string }[];
  email_suppression: { suppressed: boolean; info: null };
};
type Listing = { members: Member[]; meta: { pagination: { total: number } } };

function row({ id, email, subscribed, newsletters, email_suppression }: Member) {
  return {
    id,
    email,
    subscribed,
    newsletters: newsletters.map(({ id }) => ({ id })),
    email_suppression,
  };
}

async function compare(
  owner: APIRequestContext,
  origin: string,
  disable: (id: string) => Promise<void>,
) {
  const { newsletters } = await checkedAdminJson<{
    newsletters: { id: string; slug: string; status: string }[];
  }>("Active newsletters", 200, () => owner.get(admin + "newsletters/"));
  expect(newsletters.map(({ slug, status }) => [slug, status])).toEqual([
    ["default-newsletter", "active"],
    ["anchor", "active"],
  ]);
  const [primary, anchor] = newsletters;
  async function add(name: string, selected: string[], suppressed = false): Promise<Member> {
    const email = name + "@example.test";
    const newsletters = selected.map((id) => ({ id }));
    const {
      members: [{ id }],
    } = await checkedAdminJson<{ members: Member[] }>("Create reader", 201, () =>
      owner.post(path, { data: { members: [{ email, newsletters }] } }),
    );
    if (suppressed) await disable(id);
    return {
      id,
      email,
      subscribed: selected.length > 0,
      newsletters,
      email_suppression: { suppressed, info: null },
    };
  }

  // A disabled address may still have a newsletter association.
  const d = await add("d-cove", [primary.id], true);
  const b = await add("brook", [anchor.id]);
  const a = await add("a-cove", [primary.id, anchor.id]);
  const e = await add("elm", [], true);
  const c = await add("c-cove", []);

  async function profiles() {
    const results = [];
    for (const expected of [a, b, c, d, e]) {
      const {
        members: [saved],
      } = await checkedAdminJson<{ members: Member[] }>("Read profile", 200, () =>
        owner.get(path + expected.id + "/"),
      );
      expect(row(saved)).toEqual(expected);
      results.push(saved);
    }
    return results;
  }

  async function pages(filter: string, ascending: Member[], search = "") {
    for (const order of ["email asc", "email desc"]) {
      const rows = order === "email asc" ? ascending : [...ascending].reverse();
      for (let page = 1; page <= rows.length; page++) {
        const params = { filter, ...(search && { search }), order, limit: "1", page: String(page) };
        const label = JSON.stringify(params);
        const response = await adminClientCall(label, () => owner.get(path, { params }));
        expect.soft(response.status(), label).toBe(200);
        if (response.status() !== 200) continue;
        expect(response.headers()["x-cache-invalidate"], label).toBeUndefined();
        const { members, meta } = (await response.json()) as Listing;
        const actual = members.map(row);
        const pagination = { ...meta.pagination };
        if (changed && search && order === "email asc" && page === 1) {
          if (filter === "(subscribed:false,email_disabled:1)") actual[0] = a;
          if (filter === "(email_disabled:1)") pagination.total++;
          if (filter === "(newsletters.slug:-'default-newsletter',email_disabled:1)") actual[0] = a;
          if (filter === "(newsletters.slug:'anchor'+email_disabled:0)") pagination.total++;
        }
        expect.soft(actual, label + " rows").toEqual([rows[page - 1]]);
        expect.soft(pagination, label + " pagination").toEqual({
          page,
          pages: rows.length,
          limit: 1,
          total: rows.length,
          prev: page > 1 ? page - 1 : null,
          next: page < rows.length ? page + 1 : null,
        });
      }
    }
  }

  const before = await profiles();
  for (const [filter, all, matching] of [
    ["(subscribed:true+email_disabled:0)", [a, b], [a]],
    ["(subscribed:false,email_disabled:1)", [c, d, e], [c, d]],
    ["(subscribed:false+email_disabled:0)", [c], [c]],
    ["(subscribed:true,email_disabled:1)", [a, b, d, e], [a, d]],
    ["(email_disabled:1)", [d, e], [d]],
    ["(email_disabled:0)", [a, b, c], [a, c]],
    ["(newsletters.slug:'default-newsletter'+email_disabled:0)", [a], [a]],
    ["(newsletters.slug:-'default-newsletter',email_disabled:1)", [b, c, d, e], [c, d]],
    ["(newsletters.slug:'anchor'+email_disabled:0)", [a, b], [a]],
    ["(newsletters.slug:-'anchor',email_disabled:1)", [c, d, e], [c, d]],
  ] as const) {
    const guest = await fetch(origin + path + "?filter=" + encodeURIComponent(filter), {
      redirect: "manual",
    });
    expect(guest.status).toBe(403);
    expect(await guest.json()).toMatchObject({ errors: [{ type: "NoPermissionError" }] });
    await pages(filter, [...all]);
    await pages(filter, [...matching], "COVE");
  }
  // The Worker must not drop a repeated filter or reinterpret a mismatched pair.
  if (process.env.PARITY_WORKER === "1") {
    for (const filters of [
      ["(newsletters.slug:'anchor'+email_disabled:0)", "status:free"],
      ["(newsletters.slug:'anchor',email_disabled:1)"],
      ["(newsletters.slug:-'anchor'+email_disabled:0)"],
    ]) {
      const query = new URLSearchParams(filters.map((filter) => ["filter", filter]));
      const body = await checkedAdminJson("Reject invalid directory filter", 400, () =>
        owner.get(path + "?" + query),
      );
      expect(body).toMatchObject({ errors: [{ type: "BadRequestError" }] });
    }
  }
  // Full responses include signed links, so keep them out of assertion output.
  expect(isDeepStrictEqual(await profiles(), before), "Reads preserved profiles and choices").toBe(
    true,
  );
}

test("Owner directory distinguishes newsletter preferences from disabled delivery", async () => {
  const site =
    process.env.PARITY_WORKER === "1" ? await workerPublication() : disposableGhost(28298);
  let staff: APIRequestContext | undefined;
  try {
    if ("start" in site) site.start();
    const owner = await request.newContext({
      baseURL: site.origin,
      extraHTTPHeaders: { Origin: site.origin },
    });
    staff = owner;
    const password = randomUUID();
    const { name, email, site: blogTitle } = fixture;
    await checkedAdminJson("Set up publication", 201, () =>
      owner.post(admin + "authentication/setup/", {
        data: { setup: [{ blogTitle, name, email, password }] },
      }),
    );
    const session = await adminClientCall("Owner sign in", () =>
      owner.post(admin + "session/", { data: { username: email, password } }),
    );
    expect(session.status()).toBe(201);
    if ("db" in site) await site.db.prepare(seed).run();
    else site.fixtureSql(seed);
    await compare(owner, site.origin, async (id) => {
      if ("db" in site) {
        const result = await site.db
          .prepare("UPDATE member_profile SET email_disabled = 1 WHERE id = ?")
          .bind(id)
          .run();
        expect(result.meta.changes).toBe(1);
      } else {
        expect(id).toMatch(/^[a-f0-9]{24}$/);
        site.fixtureSql(`UPDATE members SET email_disabled = 1 WHERE id = '${id}'`);
      }
    });
  } finally {
    try {
      await staff?.dispose();
    } finally {
      await site.stop();
    }
  }
});

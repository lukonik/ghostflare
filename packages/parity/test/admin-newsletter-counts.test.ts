import { randomUUID } from "node:crypto";
import { request, type APIRequestContext } from "playwright";
import { expect, test } from "vitest";
import { adminClientCall, checkedAdminJson } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { disposableGhost } from "../target";
import { workerPublication } from "../worker-target";

const admin = "/ghost/api/admin/";
const path = admin + "newsletters/";
const seed = `INSERT INTO newsletters
  (id, uuid, name, slug, status, sort_order, created_at, updated_at) VALUES
  ('000000000000000000000001','00000000-0000-4000-8000-000000000001',
   'Anchor','anchor','active',1,'2024-01-01','2024-01-01'),
  ('000000000000000000000002','00000000-0000-4000-8000-000000000002',
   'Beacon','beacon','archived',2,'2024-01-01','2024-01-01')`;
const expected = [
  { slug: "default-newsletter", count: { members: 2, active_members: 1, posts: 0 } },
  { slug: "anchor", count: { members: 2, active_members: 2, posts: 0 } },
  { slug: "beacon", count: { members: 0, active_members: 0, posts: 0 } },
];
type Listing = {
  newsletters: { id: string; slug: string; count?: Record<string, number> }[];
  meta: unknown;
};
const all = "count.members,count.active_members,count.posts";

async function compare(owner: APIRequestContext, disableEmail: (id: string) => Promise<void>) {
  async function browse(params: Record<string, string> = {}): Promise<Listing> {
    const label = JSON.stringify(params);
    const response = await adminClientCall(label, () => owner.get(path, { params }));
    expect(response.status(), label).toBe(200);
    expect(response.headers()["x-cache-invalidate"], label).toBeUndefined();
    return response.json();
  }
  const { newsletters } = await browse();
  expect(newsletters.map(({ slug }) => slug)).toEqual(expected.map(({ slug }) => slug));
  const [primary, anchor] = newsletters;
  const readers: { id: string; selected: readonly string[] }[] = [];
  for (const [name, selected] of [
    ["both", [primary.id, anchor.id]],
    ["disabled", [primary.id]],
    ["anchor", [anchor.id]],
    ["none", []],
  ] as const) {
    const {
      members: [{ id }],
    } = await checkedAdminJson<{ members: { id: string }[] }>("Create " + name, 201, () =>
      owner.post(admin + "members/", {
        data: {
          members: [{ email: name + "@example.test", newsletters: selected.map((id) => ({ id })) }],
        },
      }),
    );
    readers.push({ id, selected });
    if (name === "disabled") await disableEmail(id);
  }
  async function subscriptions() {
    for (const { id, selected } of readers) {
      const { members } = await checkedAdminJson<{ members: { newsletters: { id: string }[] }[] }>(
        "Read subscriber",
        200,
        () => owner.get(admin + "members/" + id + "/"),
      );
      expect(members[0].newsletters.map(({ id }) => id).sort()).toEqual([...selected].sort());
    }
  }
  await subscriptions();
  const before = await browse();
  expect(before.newsletters.every((row) => !("count" in row))).toBe(true);
  expect(await browse({ include: "unknown" })).toEqual(before);
  const changed = import.meta.env.MODE === "changed";
  for (const include of [
    "count.members",
    "count.active_members",
    "count.posts",
    "count.members,count.active_members",
    "count.members,count.posts",
    "count.active_members,count.posts",
    all,
  ]) {
    const keys = include.split(",");
    const rows = expected.map(({ slug, count }) => ({
      slug,
      count: Object.fromEntries(
        Object.entries(count).filter(([key]) => keys.includes("count." + key)),
      ),
    }));
    const result = await browse({ include });
    const actual = result.newsletters.map(({ slug, count }) => ({ slug, count: { ...count } }));
    if (changed && include === all) actual[0].count.active_members++;
    if (changed && include === "count.posts") actual[1].count.members = 2;
    expect.soft(actual, include).toEqual(rows);
    expect.soft(result.meta, include).toEqual(before.meta);
    const projected = await browse({ include, fields: "slug" });
    // On the pin, fields selects the slug alone even with a count include.
    expect
      .soft(projected.newsletters, include + " with slug")
      .toEqual(rows.map(({ slug }) => ({ slug })));
    expect.soft(projected.meta, include + " with slug").toEqual(before.meta);
  }
  for (const [filter, rows] of [
    ["status:active", expected.slice(0, 2)],
    ["status:archived", expected.slice(2)],
  ] as const) {
    for (const page of [1, 2]) {
      const params = { include: all, filter, limit: "1", page: String(page) };
      const label = JSON.stringify(params);
      const result = await browse(params);
      const actual = result.newsletters.map(({ slug, count }) => ({ slug, count }));
      expect.soft(actual, label).toEqual(rows.slice(page - 1, page));
      expect.soft(result.meta, label).toEqual({
        pagination: {
          page,
          pages: rows.length,
          limit: 1,
          total: rows.length,
          prev: page === 2 && rows.length === 2 ? 1 : null,
          next: page < rows.length ? 2 : null,
        },
      });
    }
  }
  expect(await browse(), "Unchanged directory").toEqual(before);
  await subscriptions();
}

test("Owner newsletter listings return exactly the requested member, active member and post counts", async () => {
  const site =
    process.env.PARITY_WORKER === "1" ? await workerPublication() : disposableGhost(28275);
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
    await checkedAdminJson("Set up newsletter publication", 201, () =>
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
    const guest = await fetch(site.origin + path + "?include=" + all, { redirect: "manual" });
    expect(guest.status).toBe(403);
    expect(await guest.json()).toMatchObject({ errors: [{ type: "NoPermissionError" }] });
    await compare(owner, async (id) => {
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

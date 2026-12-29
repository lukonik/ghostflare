import { randomUUID } from "node:crypto";
import { chromium, type Browser, type Page } from "playwright";
import { expect, test } from "vitest";
import { adminClientCall, checkedAdminJson } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { openPage } from "../member-helpers";
import { disposableGhost } from "../target";
import { workerPublication } from "../worker-target";

const admin = "/ghost/api/admin/";
const path = admin + "newsletters/";
const seed = `INSERT INTO newsletters
  (id, uuid, name, slug, status, sort_order, created_at, updated_at) VALUES
  ('000000000000000000000001','00000000-0000-4000-8000-000000000001',
   'Anchor','anchor','active',1,'2024-01-01','2024-01-01'),
  ('000000000000000000000002','00000000-0000-4000-8000-000000000002',
   'beacon','beacon','archived',2,'2024-01-01','2024-01-01')`;

const anchor = { name: "Anchor", slug: "anchor", status: "active" };
const beacon = { name: "beacon", slug: "beacon", status: "archived" };
const ferry = { name: fixture.site, slug: "default-newsletter", status: "active" };
type Listing = { newsletters: (typeof anchor & { id?: string })[]; meta: unknown };

async function compare(staff: Page) {
  const owner = staff.request;
  async function browse(params: Record<string, string> = {}): Promise<Listing> {
    const label = JSON.stringify(params);
    const response = await adminClientCall(label, () => owner.get(path, { params }));
    expect(response.status(), label).toBe(200);
    expect(response.headers()["x-cache-invalidate"], label).toBeUndefined();
    return response.json();
  }
  const {
    members: [reader],
  } = await checkedAdminJson<{ members: { id: string }[] }>("Subscribe to Anchor", 201, () =>
    owner.post(admin + "members/", {
      data: {
        members: [
          { email: "anchor@example.test", newsletters: [{ id: "000000000000000000000001" }] },
        ],
      },
    }),
  );
  const subscriptions = async () => {
    const { members } = await checkedAdminJson<{ members: { newsletters: { id: string }[] }[] }>(
      "Read subscriber",
      200,
      () => owner.get(admin + "members/" + reader.id + "/"),
    );
    return members[0].newsletters.map(({ id }) => id);
  };
  const before = await browse();
  expect.soft(before.newsletters).toMatchObject([ferry, anchor, beacon]);
  expect
    .soft(before.meta)
    .toEqual({ pagination: { page: 1, pages: 1, total: 3, limit: 15, prev: null, next: null } });
  expect(await subscriptions()).toEqual(["000000000000000000000001"]);

  const changed = import.meta.env.MODE === "changed";
  for (const [filter, rows] of [
    ["", [anchor, ferry, beacon]],
    ["status:active", [anchor, ferry]],
    ["status:archived", [beacon]],
  ] as const) {
    for (const order of ["name asc", "name desc"]) {
      const expected = order === "name asc" ? [...rows] : [...rows].reverse();
      for (const [limit, page] of [
        [1, 1],
        [1, 2],
        ["all", 1],
        [101, 1],
      ] as const) {
        const params = {
          order,
          fields: "name,slug,status",
          limit: String(limit),
          page: String(page),
          ...(filter && { filter }),
        };
        const label = JSON.stringify(params);
        const { newsletters, meta } = await browse(params);
        const actual = newsletters.map((row) => ({ ...row }));
        if (changed && !filter && order === "name asc") {
          if (limit === "all") actual.reverse();
          if (limit === 101) actual[0].id = "extra";
        }
        expect
          .soft(actual, label + " ordered fields")
          .toEqual(limit === 1 ? expected.slice(page - 1, page) : expected);
        const pages = limit === 1 ? expected.length : 1;
        expect.soft(meta, label + " metadata").toEqual({
          pagination: {
            page,
            limit: limit === 1 ? 1 : 100,
            total: expected.length,
            pages,
            prev: page > 1 && page <= pages ? 1 : null,
            next: page < pages ? page + 1 : null,
          },
        });
      }
    }
  }
  for (const field of ["name", "slug", "status"] as const) {
    expect
      .soft((await browse({ fields: field })).newsletters, field)
      .toEqual([ferry, anchor, beacon].map((row) => ({ [field]: row[field] })));
  }
  expect.soft(await browse({ include: "unknown" }), "Unknown include is ignored").toEqual(before);

  // The full directory includes the archive. Member choices must still show only active lists.
  await staff.goto("/ghost/#/members/" + reader.id + "/");
  const choices = staff.getByTestId("member-newsletters-field");
  for (const list of [anchor, ferry]) {
    const toggle = choices.getByRole("switch", { name: "Subscribe to " + list.name, exact: true });
    await toggle.waitFor();
    expect(await toggle.getAttribute("aria-checked")).toBe(String(list === anchor));
  }
  expect(await choices.getByRole("switch").count()).toBe(2);
  expect(await choices.getByText(beacon.name, { exact: true }).count()).toBe(0);

  expect(await browse(), "Unmodified directory").toEqual(before);
  expect(await subscriptions(), "Unmodified subscriptions").toEqual(["000000000000000000000001"]);
}

test("Owner newsletter listings select ordered pages across active and archived subscriptions", async () => {
  const site =
    process.env.PARITY_WORKER === "1" ? await workerPublication() : disposableGhost(28266);
  let browser: Browser | undefined;
  try {
    if ("start" in site) site.start();
    browser = await chromium.launch({ channel: "chrome" });
    const page = await openPage(browser, site.origin);
    const owner = page.request;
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
    const guest = await fetch(site.origin + path + "?fields=name&filter=status:archived", {
      redirect: "manual",
    });
    expect(guest.status).toBe(403);
    expect(await guest.json()).toMatchObject({ errors: [{ type: "NoPermissionError" }] });
    await compare(page);
  } finally {
    try {
      await browser?.close();
    } finally {
      await site.stop();
    }
  }
});

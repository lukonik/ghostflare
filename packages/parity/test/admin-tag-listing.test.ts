import { randomUUID } from "node:crypto";
import { request, type APIRequestContext } from "playwright";
import { expect, test } from "vitest";
import { adminClientCall, checkedAdminJson } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { disposableGhost } from "../target";
import { workerPublication } from "../worker-target";

const path = "/ghost/api/admin/tags/";
const ascending = Array.from({ length: 101 }, (_, index) => {
  const number = String(index + 1).padStart(3, "0");
  return { name: "Harbour " + number, slug: "harbour-" + number };
});
const descending = [...ascending].reverse();
const filter = "slug:[" + descending.map(({ slug }) => slug).join(",") + "]";
type Listing = {
  tags: (typeof ascending)[number][];
  meta: { pagination: { limit: number } };
};

async function compare(owner: APIRequestContext) {
  const browse = (query: string) =>
    checkedAdminJson<Listing>(query, 200, () =>
      owner.get(path + "?" + query, { params: { filter } }),
    );
  const snapshot = async () => {
    const query = "order=name%20asc&include=count.posts&limit=100&page=";
    const first = await browse(query + "1");
    const last = await browse(query + "2");
    return [...first.tags, ...last.tags];
  };
  const before = await snapshot();
  expect(before).toMatchObject(ascending.map((tag) => ({ ...tag, count: { posts: 0 } })));

  const changed = import.meta.env.MODE === "changed";
  for (const [limit, order, fields, expected] of [
    ["101", "asc", "fields=name,slug", ascending],
    ["all", "DESC", "fields=NAME,%20Slug", descending],
    ["nonsense", "asc", "fields=name,slug", ascending],
    ["101", "DESC", "fields=name&fields=slug", descending],
  ] as const) {
    for (const page of [1, 2]) {
      const query = `limit=${limit}&order=name%20${order}&${fields}&page=${page}`;
      const { tags, meta } = await browse(query);
      const pagination =
        changed && limit === "101" && order === "asc" && page === 1
          ? { ...meta.pagination, limit: 101 }
          : meta.pagination;
      const rows = changed && limit === "all" && page === 2 ? [descending[0]] : tags;
      expect.soft(pagination, query + " pagination").toEqual({
        limit: 100,
        total: 101,
        page,
        pages: 2,
        prev: page === 1 ? null : 1,
        next: page === 1 ? 2 : null,
      });
      expect
        .soft(rows, query + " ordered fields")
        .toEqual(expected.slice((page - 1) * 100, page * 100));
    }
  }
  for (const [field, value] of [
    ["limit", "1x"],
    ["page", "-1"],
    ["order", "name!"],
  ]) {
    const response = await adminClientCall("Invalid " + field, () =>
      owner.get(path, { params: { [field]: value } }),
    );
    expect.soft(response.status(), field + " status").toBe(422);
    if (response.status() !== 422) continue;
    expect.soft(await response.json(), field + " error").toMatchObject({
      errors: [
        {
          type: "ValidationError",
          message: "Validation error, cannot list tags.",
          context: "Validation (matches) failed for " + field + " undefined." + field,
        },
      ],
    });
  }
  for (const [query, context] of [
    ["fields[x]=slug", "Params must be a string or array"],
    ["fields=name&fields[x]=slug", "Params must contain only strings"],
    ["fields[0]=name&fields[0]=slug", "Params must contain only strings"],
  ]) {
    const response = await adminClientCall("Invalid tag fields", () =>
      owner.get(path + "?" + query),
    );
    expect.soft(response.status(), query).toBe(400);
    if (response.status() !== 400) continue;
    expect.soft(await response.json(), query).toMatchObject({
      errors: [
        {
          type: "IncorrectUsageError",
          message: "Incorrect usage error, cannot list tags.",
          context,
        },
      ],
    });
  }
  expect(await snapshot(), "Tag records after browsing and rejected queries").toEqual(before);
}

test("The Owner can browse ordered tag projections across the 100-row boundary", async () => {
  const site =
    process.env.PARITY_WORKER === "1" ? await workerPublication() : disposableGhost(28250);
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
    await checkedAdminJson("Set up the tag publication", 201, () =>
      owner.post("/ghost/api/admin/authentication/setup/", {
        data: { setup: [{ blogTitle, name, email, password }] },
      }),
    );
    const session = await adminClientCall("Sign in as the Owner", () =>
      owner.post("/ghost/api/admin/session/", { data: { username: email, password } }),
    );
    expect(session.status()).toBe(201);
    for (const tag of descending) {
      await checkedAdminJson("Create " + tag.name, 201, () =>
        owner.post(path, { data: { tags: [tag] } }),
      );
    }
    const guest = await fetch(site.origin + path + "?limit=101&fields=name", {
      redirect: "manual",
    });
    expect(guest.status).toBe(403);
    await compare(owner);
  } finally {
    try {
      await staff?.dispose();
    } finally {
      await site.stop();
    }
  }
});

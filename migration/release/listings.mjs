// Compare G12c through the same HTTP requests on two disposable publications.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { isDeepStrictEqual } from "node:util";
import { fixture } from "../../packages/parity/fixture.ts";
import { disposableGhost } from "../../packages/parity/target.ts";
import { workerPublication } from "../../packages/parity/worker-target.ts";

const { request } = createRequire(new URL("../../packages/parity/package.json", import.meta.url))(
  "playwright",
);

const tag = "release-listing-fixture";
const titles = { A: "Amber fixture", Z: "Zinc fixture" };
const boundary = process.argv.includes("--boundary");
const changed = process.argv.includes("--changed");
function fixtures(resource) {
  if (!boundary) {
    return [
      { title: titles.Z, published_at: "2025-01-02T12:00:00.000Z" },
      { title: titles.A, published_at: "2025-01-01T12:00:00.000Z" },
    ];
  }
  const start = Date.parse("2025-01-03T12:00:00.000Z");
  return Array.from({ length: 101 }, (_, index) => ({
    title: `Boundary ${resource} ${String(index + 1).padStart(3, "0")}`,
    published_at: new Date(start + index * 60_000).toISOString(),
  }));
}
const boundaryRequests = {
  "limit=100 page=1": { limit: 100, page: 1 },
  "limit=100 page=2": { limit: 100, page: 2 },
  "limit=101 page=1": { limit: 101, page: 1 },
  "limit=101 page=2": { limit: 101, page: 2 },
};
const routes = [
  { api: "admin", resource: "posts", defaultOrder: "ZA" },
  { api: "admin", resource: "pages", defaultOrder: "ZA" },
  { api: "content", resource: "pages", defaultOrder: "AZ" },
];
const paginationKeys = ["page", "limit", "pages", "total", "prev", "next"];
const errors = ["BadRequestError", "ValidationError", "NoPermissionError", "UnauthorizedError"];

function requestedOrder(defaultOrder) {
  return defaultOrder === "ZA" ? "title asc" : "title desc";
}

async function response(pending, label) {
  // Playwright transport details may include credentials in request options.
  return pending.catch(() => {
    throw new Error(`${label} request failed`);
  });
}

async function browse(client, route, params, label) {
  const { api, resource } = route;
  const res = await response(
    client.get(`${api}/${resource}/`, { params: { filter: `tag:${tag}`, ...params } }),
    label,
  );
  const status = res.status();
  const data = await res.json().catch(() => null);
  if (status !== 200) {
    const type = data?.errors?.[0]?.type;
    return { status, error: errors.includes(type) ? type : "unrecognized error" };
  }
  const rows = data?.[resource];
  const pagination = data?.meta?.pagination;
  const result = { status, rows: null, order: null, pagination: null };
  if (Array.isArray(rows)) {
    result.rows = rows.length;
    result.order = boundary
      ? rows.map((row) => row?.title ?? null)
      : rows
          .map((row) => (row?.title === titles.A ? "A" : row?.title === titles.Z ? "Z" : "?"))
          .join("");
    if (params.fields) {
      result.titleOnly =
        rows.length > 0 &&
        rows.every((row) => row && Object.hasOwn(row, "title") && Object.keys(row).length === 1);
    }
  }
  if (pagination && typeof pagination === "object") {
    result.pagination = Object.fromEntries(
      paginationKeys.map((key) => {
        const value = pagination[key];
        return [key, value === null || Number.isSafeInteger(value) ? value : "missing or invalid"];
      }),
    );
  }
  return result;
}

async function observe(site, target) {
  let staff, reader;
  try {
    site.start?.();
    const { origin } = site;
    const baseURL = origin + "/ghost/api/";
    staff = await request.newContext({
      baseURL,
      extraHTTPHeaders: { Origin: origin },
      maxRedirects: 0,
    });
    reader = await request.newContext({ baseURL, maxRedirects: 0 });
    const { site: blogTitle, name, email } = fixture;
    const password = randomUUID();
    const setup = await response(
      staff.post("admin/authentication/setup/", {
        data: { setup: [{ blogTitle, name, email, password }] },
      }),
      "Owner setup",
    );
    assert.equal(setup.status(), 201, "Owner setup");
    const login = await response(
      staff.post("admin/session/", { data: { username: email, password } }),
      "Owner session",
    );
    assert.equal(login.status(), 201, "Owner session");
    for (const resource of ["posts", "pages"]) {
      for (const { title, published_at } of fixtures(resource)) {
        const label = `Seed ${resource} ${title}`;
        const res = await response(
          staff.post(`admin/${resource}/`, {
            data: { [resource]: [{ title, status: "published", published_at, tags: [tag] }] },
          }),
          label,
        );
        assert.equal(res.status(), 201, label);
        const saved = (await res.json().catch(() => null))?.[resource]?.[0];
        assert.ok(saved?.title === title && saved.status === "published", label);
      }
    }
    const home = await response(reader.get("/"), "Publication homepage");
    assert.equal(home.status(), 200, "Publication homepage");
    const key = (await home.text()).match(/data-key="([a-f0-9]+)"/)?.[1];
    assert.ok(key, "Missing fixture Content key");

    const observations = {};
    for (const route of routes) {
      const { api, resource, defaultOrder } = route;
      const auth = api === "content" ? { key } : {};
      const order = requestedOrder(defaultOrder);
      const requests = boundary
        ? boundaryRequests
        : {
            "limit=1 page=1": { limit: 1, page: 1 },
            "limit=1 page=2": { limit: 1, page: 2 },
            "limit=100": { limit: 100 },
            "limit=101": { limit: 101 },
            [`limit=100 order=${order}`]: { limit: 100, order },
            "limit=100 fields=title": { limit: 100, fields: "title" },
          };
      for (const [test, params] of Object.entries(requests)) {
        const label = `${api} ${resource} ${test}`;
        const observed = await browse(
          api === "content" ? reader : staff,
          route,
          { ...auth, ...params },
          label,
        );
        observations[label] = observed;
        if (boundary && Array.isArray(observed.order)) {
          const { order, ...summary } = observed;
          console.log(
            `${target} ${label} ${JSON.stringify({
              ...summary,
              first: order[0],
              last: order.at(-1),
            })}`,
          );
        } else {
          console.log(`${target} ${label} ${JSON.stringify(observed)}`);
        }
      }
    }
    return observations;
  } finally {
    try {
      await Promise.all([staff?.dispose(), reader?.dispose()]);
    } finally {
      await site.stop();
    }
  }
}

function ordinary(limit, page, order) {
  return {
    status: 200,
    rows: order.length,
    order,
    pagination: {
      page,
      limit,
      pages: limit === 1 ? 2 : 1,
      total: 2,
      prev: page === 2 ? 1 : null,
      next: limit === 1 && page === 1 ? 2 : null,
    },
  };
}

function ordinaryControls(baseline) {
  if (changed) {
    baseline["admin posts limit=101"].pagination.limit = 101;
    console.log("Changed control sets the copied Ghost Admin posts pagination limit to 101");
  }
  const controls = [];
  for (const { api, resource, defaultOrder } of routes) {
    const path = `${api} ${resource}`;
    for (const [test, expected] of [
      ["limit=1 page=1", ordinary(1, 1, defaultOrder[0])],
      ["limit=1 page=2", ordinary(1, 2, defaultOrder[1])],
      ["limit=100", ordinary(100, 1, defaultOrder)],
    ]) {
      const label = `${path} ${test}`;
      assert.deepEqual(baseline[label], expected, `Ghost ordinary listing ${label}`);
      controls.push(label);
    }
    assert.deepEqual(
      baseline[`${path} limit=101`],
      baseline[`${path} limit=100`],
      `Ghost cap ${path} limit=101`,
    );
    const sort = `${path} limit=100 order=${requestedOrder(defaultOrder)}`;
    assert.deepEqual(
      baseline[sort],
      ordinary(100, 1, defaultOrder[1] + defaultOrder[0]),
      `Ghost order ${sort}`,
    );
    const fields = `${path} limit=100 fields=title`;
    assert.deepEqual(
      baseline[fields],
      { ...ordinary(100, 1, defaultOrder), titleOnly: true },
      `Ghost projection ${fields}`,
    );
  }
  return controls;
}

function boundaryControls(baseline) {
  if (changed) {
    baseline["admin posts limit=101 page=2"].order[0] =
      baseline["admin posts limit=101 page=1"].order[0];
    console.log("Changed control copies a title from the first page into the second page");
  }
  const controls = [];
  for (const { api, resource } of routes) {
    const path = `${api} ${resource}`;
    const expectedTitles = fixtures(resource)
      .map(({ title }) => title)
      .sort();
    for (const limit of [100, 101]) {
      const observedTitles = [];
      for (const page of [1, 2]) {
        const label = `${path} limit=${limit} page=${page}`;
        const { status, rows, order, pagination } = baseline[label];
        assert.equal(status, 200, `Ghost boundary status ${label}`);
        assert.equal(rows, page === 1 ? 100 : 1, `Ghost boundary rows ${label}`);
        assert.deepEqual(
          pagination,
          {
            page,
            limit: 100,
            pages: 2,
            total: 101,
            prev: page === 1 ? null : 1,
            next: page === 1 ? 2 : null,
          },
          `Ghost boundary pagination ${label}`,
        );
        assert.ok(Array.isArray(order), `Ghost boundary titles ${label}`);
        observedTitles.push(...order);
        if (limit === 100) controls.push(label);
      }
      assert.deepEqual(
        observedTitles.sort(),
        expectedTitles,
        `Ghost boundary title coverage ${path} limit=${limit}`,
      );
    }
    for (const page of [1, 2]) {
      assert.deepEqual(
        baseline[`${path} limit=101 page=${page}`],
        baseline[`${path} limit=100 page=${page}`],
        `Ghost boundary cap ${path} page=${page}`,
      );
    }
  }
  return controls;
}

const ghost = await observe(disposableGhost(2598), "Ghost");
const baseline = structuredClone(ghost);
const controls = boundary ? boundaryControls(baseline) : ordinaryControls(baseline);
const worker = await observe(await workerPublication(), "Worker");
for (const label of controls) {
  assert.deepEqual(
    worker[label],
    ghost[label],
    `${boundary ? "Boundary" : "Ordinary"} listing ${label}`,
  );
}
const differences = Object.keys(ghost).filter(
  (label) => !isDeepStrictEqual(worker[label], ghost[label]),
);
assert.deepEqual(
  differences,
  [],
  boundary ? "G12c boundary listing differences" : "G12c listing differences",
);

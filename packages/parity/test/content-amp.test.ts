import { randomUUID } from "node:crypto";
import { request } from "playwright";
import { assert, expect, test } from "vitest";
import { checkedAdminJson } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { disposableGhost } from "../target";

const prefix = "/ghost/api/content/pages/slug/";
const mode = import.meta.env.MODE;

const legacy = {
  status: 301,
  type: "text/plain; charset=utf-8",
  cache: "public, max-age=31536000",
  version: "v6.85",
  redirected: true,
  mountedDestination: true,
  destination: false,
};

function refusal(keyed: boolean, method: string) {
  return {
    status: keyed ? 404 : 403,
    type: "application/json; charset=utf-8",
    cache:
      keyed && method === "GET"
        ? "no-cache, max-age=0, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0"
        : "no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0",
    version: "v6.85",
    redirected: false,
    mountedDestination: false,
    destination: false,
  };
}

async function observe(origin: string, key: string, slug: string, keyed: boolean, method: string) {
  const query = new URLSearchParams();
  if (keyed) query.set("key", key);
  query.set("fields", "id,slug");
  query.set("limit", "1");
  const search = "?" + query;
  const response = await fetch(origin + prefix + slug + "/" + search, {
    method,
    redirect: "manual",
    headers: { Origin: "https://reader.example.test", "Accept-Version": "v6.0" },
  }).catch(() => {
    throw new Error("Content request failed");
  });
  const body = await response.text().catch(() => {
    throw new Error("Content response unreadable");
  });
  const headers = response.headers;
  const location = headers.get("location");
  // Ghost strips AMP from req.url after mounting the Content API.
  // Compare both the mounted redirect and the full Content path without exposing the query.
  const target = location ? URL.parse(location, origin + prefix + slug + "/") : null;
  const mountedDestination = target?.href === origin + "/pages/slug/" + search;
  const destination = target?.href === origin + prefix + search;
  if (!keyed) {
    assert(!body.includes(key), "Anonymous body must exclude the publication key");
    headers.forEach((value) => {
      assert(!value.includes(key), "Anonymous headers must exclude the publication key");
    });
  }
  const safe = (name: string) => {
    const value = headers.get(name);
    return value?.includes(key) || value?.includes("?") ? "redacted" : value;
  };
  return {
    status: response.status,
    type: safe("content-type"),
    cache: safe("cache-control"),
    version: safe("content-version"),
    empty: body.length === 0,
    redirected: location !== null,
    mountedDestination,
    destination,
  };
}

test("Content page slugs distinguish legacy AMP redirects from ordinary misses", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(28337);
  const { origin } = site;
  const staff = await request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  try {
    if ("start" in site) site.start();
    const password = randomUUID();
    const { email, name, site: blogTitle } = fixture;
    await checkedAdminJson("Owner setup", 201, () =>
      staff.post(admin + "authentication/setup/", {
        data: { setup: [{ blogTitle, name, email, password }] },
      }),
    );
    const key = (await (await fetch(origin + "/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
    assert(key, "Expected a publication key");
    for (const slug of ["amp", "missing-harbor"]) {
      for (const method of ["GET", "HEAD"]) {
        for (const repeat of [1, 2]) {
          for (const keyed of [false, true]) {
            const label = [slug, method, keyed ? "keyed" : "anonymous", repeat].join(" ");
            const result = await observe(origin, key, slug, keyed, method);
            // The Worker looks up "amp" as a page. Use --mode strict for the Ghost contract.
            const expected =
              slug === "amp" && keyed && (!worker || mode === "strict")
                ? legacy
                : refusal(keyed, method);
            const copied = { ...result };
            if (slug === "amp" && method === "GET" && keyed && repeat === 1) {
              if (mode === "changed-status") copied.status = 200;
              if (mode === "changed-destination")
                copied.mountedDestination = !result.mountedDestination;
            }
            expect.soft(copied, label).toEqual({ ...expected, empty: method === "HEAD" });
          }
        }
      }
    }
  } finally {
    try {
      await staff.dispose();
    } finally {
      await site.stop();
    }
  }
});

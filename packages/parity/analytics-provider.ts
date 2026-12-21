import { createHmac } from "node:crypto";
import { createServer } from "node:http";

export const analyticsPort = 1040;
export const analyticsWorkspace = "parity-analytics-workspace";
export const analyticsSecret = "parity-only-tinybird-admin-secret";
export const analyticsSite = "098aee69-2fb1-4160-8154-73d412c31303";

interface Hit {
  timestamp: string;
  site: string;
  post: string;
  type: string;
  path: string;
  visitor: string;
  source: string;
  location: string;
}

function bearerAllows(authorization: string, pipe: string, site: string) {
  const [header, payload, signature] = authorization.replace(/^Bearer /, "").split(".");
  if (!header || !payload || !signature) return false;
  const expected = createHmac("sha256", analyticsSecret)
    .update(header + "." + payload)
    .digest("base64url");
  if (signature !== expected) return false;
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
  return (
    claims.workspace_id === analyticsWorkspace &&
    claims.exp > Date.now() / 1000 &&
    claims.scopes.some(
      (scope: { type: string; resource: string; fixed_params: { site_uuid: string } }) =>
        scope.type === "PIPES:READ" &&
        scope.resource === pipe &&
        scope.fixed_params.site_uuid === site,
    )
  );
}

// Synthetic browsers identify themselves with a distinct User-Agent. Repeated hits in the
// same controlled visit reuse that value. Tinybird's production sessionization is out of scope.
function count(hits: Hit[]) {
  return new Set(hits.map(({ visitor, timestamp }) => visitor + "|" + timestamp.slice(0, 10))).size;
}

function grouped(hits: Hit[], key: (hit: Hit) => string) {
  const groups = new Map<string, Hit[]>();
  for (const hit of hits) {
    const value = key(hit);
    const group = groups.get(value) ?? [];
    group.push(hit);
    groups.set(value, group);
  }
  return [...groups.values()].sort((a, b) => count(b) - count(a));
}

function query(pipe: string, params: URLSearchParams, hits: Hit[]) {
  const from = params.get("date_from") ?? "";
  const to = params.get("date_to") ?? "9999-12-31";
  const post = params.get("post_uuid");
  const type = params.get("post_type");
  const posts = params.get("post_uuids")?.split(",");
  const timezone = params.get("timezone");
  if (timezone && !["UTC", "Etc/UTC"].includes(timezone)) {
    throw new Error("Expected the fixture's UTC publication timezone");
  }
  const filtered = hits.filter(
    ({ timestamp, site, path, post: uuid, type: hitType, source, location }) => {
      const day = timestamp.slice(0, 10);
      return (
        site === params.get("site_uuid") &&
        from <= day &&
        day <= to &&
        (!post || post === uuid) &&
        (!posts || posts.includes(uuid)) &&
        (!params.has("pathname") || params.get("pathname") === path) &&
        (!params.has("source") || params.get("source") === source) &&
        (!params.has("location") || params.get("location") === location) &&
        (!type || (type === "post" ? hitType === "post" : hitType !== "post"))
      );
    },
  );

  switch (pipe) {
    case "api_kpis": {
      const hourly = from === to;
      const start = Date.parse(from + "T00:00:00Z");
      const end = Date.parse(to + "T23:59:59Z");
      const step = (hourly ? 1 : 24) * 60 * 60 * 1000;
      const byDate = grouped(filtered, (hit) => hit.timestamp.slice(0, hourly ? 13 : 10));
      const data = [];
      // Ghost fills periods with zero-valued buckets even when no visitor has arrived.
      for (let time = start; time <= end; time += step) {
        const iso = new Date(time).toISOString();
        const date = hourly ? iso.slice(0, 19).replace("T", " ") : iso.slice(0, 10);
        const bucket =
          byDate.find(([hit]) => hit.timestamp.startsWith(iso.slice(0, hourly ? 13 : 10))) ?? [];
        data.push({
          date,
          visits: count(bucket),
          pageviews: bucket.length,
          bounce_rate: 0,
          avg_session_sec: 0,
        });
      }
      return data;
    }
    case "api_top_pages":
      return grouped(filtered, ({ path, post }) => path + "|" + post)
        .slice(0, Number(params.get("limit") ?? 50))
        .map((group) => ({
          pathname: group[0].path,
          post_uuid: group[0].post,
          visits: count(group),
        }));
    case "api_post_visitor_counts":
      return grouped(filtered, (hit) => hit.post).map((group) => ({
        post_uuid: group[0].post,
        visits: count(group),
      }));
    case "api_top_sources":
      return grouped(filtered, (hit) => hit.source).map((group) => ({
        source: group[0].source,
        visits: count(group),
      }));
    case "api_top_locations":
      return grouped(filtered, (hit) => hit.location).map((group) => ({
        location: group[0].location,
        visits: count(group),
      }));
    case "api_top_devices":
      return filtered.length ? [{ device: "desktop", visits: count(filtered) }] : [];
    case "api_active_visitors":
      return [
        {
          active_visitors: count(
            filtered.filter(({ timestamp }) => Date.now() - Date.parse(timestamp) < 300_000),
          ),
        },
      ];
    default:
      throw new Error("Unexpected analytics pipe " + pipe);
  }
}

export async function startAnalyticsProvider(port = 0, host = "127.0.0.1") {
  const hits: Hit[] = [];
  const reads: { pipe: string; params: Record<string, string>; status: number }[] = [];
  let failing = false;
  let changed = false;
  const server = createServer(async (request, response) => {
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Headers", "authorization,content-type,x-site-uuid");
    response.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    response.setHeader("Content-Type", "application/json");
    const send = (status: number, body: unknown) => {
      response.statusCode = status;
      response.end(JSON.stringify(body));
    };
    try {
      const { pathname, searchParams } = new URL(request.url ?? "/", "http://127.0.0.1");
      if (request.method === "OPTIONS") return send(204, null);
      if (pathname === "/health") return send(200, {});
      if (pathname === "/fixture" && request.method === "GET") return send(200, { hits, reads });
      if (pathname === "/fixture" && request.method === "POST") {
        failing = searchParams.has("failing");
        changed = searchParams.has("changed");
        return send(200, {});
      }

      if (pathname === "/v0/events" && request.method === "POST") {
        let body = "";
        for await (const part of request) body += part;
        const event = JSON.parse(body);
        const hit = typeof event.payload === "string" ? JSON.parse(event.payload) : event.payload;
        if (
          searchParams.get("name") !== "analytics_events" ||
          event.action !== "page_hit" ||
          event.version !== "1" ||
          !Number.isFinite(Date.parse(event.timestamp)) ||
          !hit?.pathname ||
          !hit.site_uuid ||
          request.headers["x-site-uuid"] !== hit.site_uuid ||
          !/ParityVisit-\w+/.test(hit["user-agent"] ?? "")
        ) {
          return send(422, { error: "Expected a synthetic publication page hit" });
        }
        hits.push({
          timestamp: event.timestamp,
          site: hit.site_uuid,
          post: ["undefined", "null"].includes(hit.post_uuid) ? "" : hit.post_uuid || "",
          type: hit.post_type,
          path: hit.pathname,
          visitor: hit["user-agent"],
          source: hit.parsedReferrer?.source ?? "",
          location: hit.location || "",
        });
        return send(202, { successful_rows: 1 });
      }

      const pipe = /^\/v0\/pipes\/(api_\w+)\.json$/.exec(pathname)?.[1];
      if (!pipe || request.method !== "GET")
        return send(404, { error: "Unexpected provider route" });
      const site = searchParams.get("site_uuid") ?? "";
      const allowed = site && bearerAllows(request.headers.authorization ?? "", pipe, site);
      const status = !allowed ? 403 : failing ? 503 : 200;
      reads.push({ pipe, params: Object.fromEntries(searchParams), status });
      if (status !== 200) return send(status, { error: "Analytics fixture rejected pipe request" });
      const data = query(pipe.replace(/_v\d+$/, ""), searchParams, hits);
      if (changed && pipe === "api_kpis") {
        const row = data.find((item) => "pageviews" in item && item.pageviews > 0);
        if (row && "pageviews" in row) row.pageviews += 1;
      }
      return send(200, { data, rows: data.length });
    } catch (error) {
      return send(422, { error: String(error) });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject).listen(port, host, resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing analytics fixture port");
  return {
    origin: `http://127.0.0.1:${address.port}`,
    stop: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}

if (process.env.PARITY_ANALYTICS_PROVIDER === "1") {
  // Docker publishes this container port only on the host's loopback.
  await startAnalyticsProvider(analyticsPort, "0.0.0.0");
}

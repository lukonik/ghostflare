import { SignJWT } from "jose";
import { z } from "zod";

export interface AnalyticsEnv {
  TINYBIRD_ENDPOINT?: string;
  TINYBIRD_TRACKER_ENDPOINT?: string;
  TINYBIRD_SITE_UUID?: string;
  TINYBIRD_WORKSPACE_ID?: string;
  TINYBIRD_ADMIN_TOKEN?: string;
  TINYBIRD_VERSION?: string;
}

function endpoint(value: string | undefined, local: boolean) {
  if (!value || !URL.canParse(value)) return;
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash) return;
  if (url.protocol === "https:" || (local && isLoopback(url))) return url;
}

function isLoopback(url: URL) {
  return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}

// Resolve publication bindings on every request. Only endpoint, version and
// site ID belong in the Admin config. Never serialize the signing credentials.
export function analyticsConfig(env: AnalyticsEnv & { ADMIN_ORIGIN?: string }) {
  const local = !!env.ADMIN_ORIGIN && isLoopback(new URL(env.ADMIN_ORIGIN));
  const api = endpoint(env.TINYBIRD_ENDPOINT, local);
  const tracker = endpoint(env.TINYBIRD_TRACKER_ENDPOINT, local);
  const id = env.TINYBIRD_SITE_UUID;
  if (
    !api ||
    api.pathname !== "/" ||
    !tracker ||
    !id ||
    !z.uuid().safeParse(id).success ||
    !env.TINYBIRD_ADMIN_TOKEN ||
    !env.TINYBIRD_WORKSPACE_ID
  )
    return null;
  return {
    stats: { endpoint: api.origin, id, version: env.TINYBIRD_VERSION === "v2" ? "v2" : undefined },
    tracker: tracker.href,
    workspace: env.TINYBIRD_WORKSPACE_ID,
    signingKey: env.TINYBIRD_ADMIN_TOKEN,
  };
}

export type AnalyticsConfig = NonNullable<ReturnType<typeof analyticsConfig>>;

// Match TinybirdService.getToken's three-hour read grants. Scope each pipe
// to this site, independent of what a caller passes in the query string.
const reports = [
  "api_kpis",
  "api_active_visitors",
  "api_post_visitor_counts",
  "api_top_locations",
  "api_top_pages",
  "api_top_sources",
  "api_top_devices",
  "api_top_utm_sources",
  "api_top_utm_mediums",
  "api_top_utm_campaigns",
  "api_top_utm_contents",
  "api_top_utm_terms",
];

export async function analyticsToken({ stats, workspace, signingKey }: AnalyticsConfig) {
  const expires = Math.floor(Date.now() / 1000) + 3 * 3600;
  const token = await new SignJWT({
    workspace_id: workspace,
    name: "tinybird-jwt-" + stats.id,
    scopes: [...reports, ...reports.map((name) => name + "_v2")].map((resource) => ({
      type: "PIPES:READ",
      resource,
      fixed_params: { site_uuid: stats.id },
    })),
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setExpirationTime(expires)
    .sign(new TextEncoder().encode(signingKey));
  return { token, exp: new Date(expires * 1000).toISOString() };
}

const row = z.object({
  post_uuid: z.string().nullish(),
  visits: z
    .union([z.number(), z.string().regex(/^\d+$/)])
    .transform(Number)
    .pipe(z.number().int().nonnegative()),
  pathname: z.string().optional(),
});

// Ghost's server-side stats client treats provider errors as missing data.
// The browser queries KPIs independently and can distinguish an outage.
export async function reportRows(
  config: AnalyticsConfig,
  pipe: "api_top_pages" | "api_post_visitor_counts",
  params: URLSearchParams,
) {
  const { stats } = config;
  const name = stats.version ? pipe + "_" + stats.version : pipe;
  const url = new URL("/v0/pipes/" + name + ".json", stats.endpoint);
  url.search = params.toString();
  url.searchParams.set("site_uuid", stats.id);
  url.searchParams.set("ghost_client", "server");
  const { token } = await analyticsToken(config);
  try {
    const response = await fetch(url, {
      headers: { Authorization: "Bearer " + token },
      // workerd accepts manual under the pinned compatibility flags. A
      // redirect is a failed read, never forward the bearer to a new URL.
      redirect: "manual",
      signal: AbortSignal.timeout(35000),
    });
    if (response.ok) {
      const result = z.object({ data: z.array(row) }).safeParse(await response.json());
      if (result.success) return result.data.data;
    }
  } catch {
    // Network and parse errors must not put the signed request in logs.
  }
  console.warn("Analytics report unavailable", pipe);
  return [];
}

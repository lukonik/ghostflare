import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { getAdmin } from "../api";

interface StatsConfig {
  endpoint: string;
  id: string;
  version?: string;
}

const count = z
  .union([z.number(), z.string().regex(/^\d+$/)])
  .transform(Number)
  .pipe(z.number().int().nonnegative());
const metric = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?)?$/)
    .refine((date) => Number.isFinite(Date.parse(date))),
  visits: count,
  pageviews: count,
});
const source = z.object({ source: z.string().nullable(), visits: count });
const location = z.object({ location: z.string().nullable(), visits: count });

export type WebMetric = z.output<typeof metric>;

export interface TopContent {
  pathname: string;
  visits: number | string;
  title?: string;
  post_id?: string;
  post_type?: string;
}

export interface TopPost {
  post_id: string;
  title: string;
  views: number | string;
}

export function useWebAnalytics(staffId: string) {
  return useQuery({
    queryKey: ["admin", "analytics", "config", staffId],
    retry: false,
    queryFn: async () => {
      const [{ config }, { settings }] = await Promise.all([
        getAdmin<{ config: { stats?: StatsConfig } }>("config/"),
        getAdmin<{ settings: { key: string; value: string | boolean | null }[] }>(
          "settings/?group=analytics",
        ),
      ]);
      const enabled = settings.find(({ key }) => key === "web_analytics_enabled")?.value;
      return { enabled: enabled === true || enabled === "true", stats: config.stats };
    },
  });
}

export async function webTraffic(
  config: StatsConfig,
  params: URLSearchParams,
  breakdowns: boolean,
  signal: AbortSignal,
) {
  async function readToken() {
    const { tinybird } = await getAdmin<{ tinybird: { token: string } | null }>("tinybird/token/");
    if (!tinybird?.token) throw new Error("Web analytics credentials are unavailable.");
    return tinybird.token;
  }

  const token = await readToken();
  let nextToken: Promise<string> | undefined;
  const search = new URLSearchParams(params);
  search.set("site_uuid", config.id);
  search.set("ghost_client", "admin");
  const version = config.version ? `_${config.version}` : "";

  async function pipe<T extends z.ZodType>(name: string, entry: T) {
    const url = `${config.endpoint.replace(/\/$/, "")}/v0/pipes/${name}${version}.json?${search}`;
    const request = (bearer: string) =>
      fetch(url, {
        headers: { Authorization: `Bearer ${bearer}` },
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.any([signal, AbortSignal.timeout(35000)]),
      });
    let response = await request(token);
    if (response.status === 401 || response.status === 403) {
      nextToken ??= readToken();
      const fresh = await nextToken;
      if (fresh !== token) response = await request(fresh);
    }
    if (!response.ok) throw new Error("Web analytics provider could not complete the request.");
    return z.object({ data: z.array(entry) }).parse(await response.json()).data;
  }

  const [metrics, sources, locations] = await Promise.all([
    pipe("api_kpis", metric),
    breakdowns ? pipe("api_top_sources", source) : [],
    breakdowns ? pipe("api_top_locations", location) : [],
  ]);
  return { metrics, sources, locations };
}

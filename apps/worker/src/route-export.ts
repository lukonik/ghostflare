import { siteTitle } from "@ghostflare/database/staff";
import { strToU8, zipSync } from "fflate";
import type { AdminIdentity } from "./auth";
import { failure, respond } from "./auth/http";
import { redirectsYaml } from "./redirects";
import type { ThemeEnv } from "./themes";

// This publication only supports Ghost's default collection and taxonomies.
// Keep both downloads on the same source, with LF endings on every platform.
const routes = [
  "routes:",
  "",
  "collections:",
  "  /:",
  "    permalink: /{slug}/",
  "    template: index",
  "",
  "taxonomies:",
  "  tag: /tag/{slug}/",
  "  author: /author/{slug}/",
  "",
].join("\n");

function filename(title: string) {
  const slug = title
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_]+/g, "-")
    .replace(/^-|-$/g, "");
  const date = new Date().toISOString().slice(0, 10);
  return (slug ? slug + "." : "") + "ghost.export." + date + ".zip";
}

export async function handleRouteExport(
  request: Request,
  env: Pick<ThemeEnv, "DB" | "THEMES">,
  role: AdminIdentity["role"],
) {
  if (request.method !== "GET") return;
  const { pathname, searchParams } = new URL(request.url);
  const path = pathname.replace(/\/$/, "");
  // settings.browse is granted to every authenticated staff role and to
  // integrations allowed through adminAccess for GET settings.
  if (path === "/ghost/api/admin/settings/routes/yaml") {
    const response = respond(200, routes);
    response.headers.set("Content-Type", "application/yaml; charset=utf-8");
    response.headers.set("Content-Disposition", 'Attachment; filename="routes.yaml"');
    return response;
  }
  if (path !== "/ghost/api/admin/exports/download" || !searchParams.has("components")) return;
  if (role !== "Owner" && role !== "Administrator")
    return failure(403, "NoPermissionError", "You do not have permission to export_content db");

  const selected = searchParams.getAll("components");
  if (selected.length === 1 && selected[0] === "")
    return failure(422, "ValidationError", "No export components selected");
  const components = (selected.length === 1 ? selected[0].split(",") : selected).map((value) =>
    value.trim().toLowerCase(),
  );
  // Other valid selections belong to the full exporter. Never silently
  // discard a component (including one passed with array syntax).
  if (components.some((value) => ["members", "analytics", "content", "themes"].includes(value)))
    return;
  if (
    components.some((value) => value !== "routes") ||
    [...searchParams.keys()].some((key) => key.startsWith("components["))
  )
    return failure(422, "ValidationError", "Validation (AllowedValues) failed for components");

  try {
    // The pair is bounded by the fixed routes file and #334's upload limit.
    // Finish both reads and build the entire archive before sending headers.
    const title = await siteTitle(env.DB);
    const redirects = await redirectsYaml(env.THEMES);
    const zip = zipSync({ "routes.yaml": strToU8(routes), "redirects.yaml": strToU8(redirects) });
    const { headers } = respond(200, null);
    headers.append("Cache-Control", "no-transform");
    headers.set("Content-Type", "application/zip");
    headers.set("Content-Disposition", 'Attachment; filename="' + filename(title) + '"');
    return new Response(zip, { headers });
  } catch {
    return failure(500, "InternalServerError", "Unable to export routing files.");
  }
}

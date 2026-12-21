import {
  addIntegration,
  deleteIntegration,
  editIntegration,
  getIntegration,
  listIntegrations,
  listWebhooks,
  refreshIntegrationKey,
  staffToken,
} from "@ghostflare/database";
import { z } from "zod";
import { failure, forbidden, readBody, respond, staffPage } from "./http";
import type { StaffIdentity } from "./roles";
import type { StaffContext } from "./staff";

// Callers cannot supply their own keys, key owners, types or roles.
const attributes = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(191).optional(),
  description: z.string().max(2000).nullish(),
  icon_image: z.string().max(2000).nullish(),
  webhooks: z.array(z.record(z.string(), z.unknown())).optional(),
});
const envelope = z.object({ integrations: z.tuple([z.record(z.string(), z.unknown())]) });

async function integrationInput(ctx: StaffContext, actorId: string, id?: string) {
  const body = await readBody(ctx.request);
  if (body instanceof Response) return body;
  const verb = id ? "edit" : "save";
  const bad = (context: string) =>
    failure(400, "BadRequestError", `Request not understood error, cannot ${verb} integration.`, {
      context,
    });
  const invalid = (context: string) =>
    failure(422, "ValidationError", `Validation error, cannot ${verb} integration.`, { context });
  const parsed = envelope.safeParse(body);
  if (!parsed.success || !Object.keys(parsed.data.integrations[0]).length)
    return bad("No root key ('integrations') provided.");
  const [input] = parsed.data.integrations;
  if (id && input.id !== undefined && input.id !== id) return bad("Invalid id provided.");
  if (input.name === "")
    return invalid("Value in [integrations.name] cannot be blank. integrations.name");
  const result = attributes.safeParse(input);
  if (!result.success) return invalid("Invalid integration details.");
  const { webhooks, ...metadata } = result.data;
  if (!webhooks) return metadata;
  if (!webhooks.length) return { ...metadata, webhooks: [] as never[] };
  // Admin sends the populated integration on rename. Preserve the relation
  // without overwriting a newer receipt or accepting nested ownership changes.
  const saved = id ? await listWebhooks(ctx.env.DB, actorId, id) : [];
  const original = new Map(saved.map((hook) => [hook.id, hook]));
  const keys = ["integration_id", "event", "target_url", "name", "secret", "api_version"] as const;
  for (const row of webhooks) {
    const hook = typeof row.id === "string" && original.get(row.id);
    if (!hook || keys.some((key) => row[key] !== hook[key]))
      return invalid("Manage webhook destinations through the webhooks endpoint.");
    original.delete(hook.id);
  }
  if (original.size) return invalid("Manage webhook destinations through the webhooks endpoint.");
  return metadata;
}

async function integration(ctx: StaffContext, actor: StaffIdentity, id?: string, keyId?: string) {
  const {
    request,
    env: { DB },
  } = ctx;
  const { method } = request;
  const action = integrationAction(method, id, keyId);
  if (!action) return;
  const refuse = () => forbidden(action, "integrations");
  if (actor.role !== "Owner" && actor.role !== "Administrator") return refuse();
  const include = new URL(request.url).searchParams.get("include")?.split(",");
  const keys = include?.includes("api_keys");
  const serialize = async (rows: { id: string }[]) => {
    if (!keyId && !include?.includes("webhooks")) return rows;
    const hooks = await listWebhooks(DB, actor.id, id);
    return rows.map((row) => ({
      ...row,
      webhooks: hooks.filter((hook) => hook.integration_id === row.id),
    }));
  };
  const missing = (verb: string, context = "Resource could not be found.") =>
    failure(404, "NotFoundError", `Resource not found error, cannot ${verb} integration.`, {
      context,
    });

  if (method === "GET") {
    if (id) {
      const row = await getIntegration(DB, actor.id, id, keys);
      return row ? respond(200, { integrations: await serialize([row]) }) : missing("read");
    }
    const page = staffPage(request);
    const rows = await listIntegrations(DB, actor.id, keys);
    return respond(200, {
      integrations: await serialize(rows.slice(page.offset, page.offset + page.limit)),
      meta: page.meta(rows.length),
    });
  }
  if (id && method === "DELETE")
    return (await deleteIntegration(DB, actor.id, id)) ? respond(204, null) : missing("delete");

  const input = await integrationInput(ctx, actor.id, id);
  if (input instanceof Response) return input;
  if (id) {
    const row = keyId
      ? await refreshIntegrationKey(DB, actor.id, id, keyId)
      : await editIntegration(DB, actor.id, id, input);
    return row
      ? respond(200, { integrations: await serialize([row]) })
      : missing("edit", keyId ? "ApiKey not found." : "Integration not found.");
  }
  if (!input.name)
    return failure(422, "ValidationError", "Validation error, cannot save integration.", {
      context: 'Validation (FieldIsRequired) failed for ["name"]',
    });
  const row = await addIntegration(DB, actor.id, { ...input, name: input.name });
  if (!row) return refuse();
  const response = respond(201, {
    integrations: include?.includes("webhooks") ? [{ ...row, webhooks: [] }] : [row],
  });
  response.headers.set("Location", `${ctx.origin}/ghost/api/admin/integrations/${row.id}/`);
  return response;
}

function integrationAction(method: string, id?: string, keyId?: string) {
  if (keyId) return method === "POST" ? "edit" : undefined;
  if (method === "GET") return id ? "read" : "browse";
  if (method === "POST" && !id) return "add";
  if (method === "PUT" && id) return "edit";
  if (method === "DELETE" && id) return "destroy";
}

export async function manageKeys(ctx: StaffContext, actor: StaffIdentity, path: string) {
  const personal = /^\/ghost\/api\/admin\/users\/([\w-]+)\/token$/.exec(path);
  const custom =
    /^\/ghost\/api\/admin\/integrations(?:\/([\w-]+)(?:\/api_key\/([\w-]+)\/refresh)?)?$/.exec(
      path,
    );
  try {
    if (custom) return await integration(ctx, actor, custom[1], custom[2]);
    const { method } = ctx.request;
    if (!personal || (method !== "GET" && method !== "PUT")) return;
    const refuse = () =>
      failure(403, "NoPermissionError", "You do not have permission to perform this action");
    if (personal[1] !== "me" && personal[1] !== actor.id) return refuse();
    const apiKey = await staffToken(ctx.env.DB, actor.id, method === "PUT");
    return apiKey ? respond(200, { apiKey }) : refuse();
  } catch {
    // D1 errors can include bound secrets. Never forward them to logs or clients.
    return failure(500, "InternalServerError", "An unexpected error occurred, please try again.", {
      code: "UNEXPECTED_ERROR",
    });
  }
}

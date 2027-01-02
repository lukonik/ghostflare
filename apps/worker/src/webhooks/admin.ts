import { addWebhook, deleteWebhook, editWebhook, WebhookInputError } from "@ghostflare/database";
import { z } from "zod";
import type { AdminIdentity } from "../auth/roles";
import type { StaffContext } from "../auth/staff";
import { failure, forbidden, readBody, respond } from "../auth/http";
import { postEvents, targetAllowed } from "./target";

// Admin sends the entire saved object on edit. Delivery receipts, IDs and
// the integration relationship cannot be changed by round-tripping it.
const fields = z.object({
  name: z.string().max(191).nullish(),
  secret: z.string().max(191).nullish(),
  api_version: z.string().min(1).max(50).optional(),
  event: z.enum([...postEvents, "tag.added", "tag.edited"]).optional(),
  target_url: z.string().max(2000).optional(),
});
const envelope = z.object({
  webhooks: z.tuple([fields.extend({ integration_id: z.string().max(24).nullish() })]),
});

export async function manageWebhook(ctx: StaffContext, actor: AdminIdentity, id?: string) {
  const { request, env } = ctx;
  const action = id
    ? request.method === "PUT"
      ? "edit"
      : request.method === "DELETE"
        ? "destroy"
        : null
    : request.method === "POST"
      ? "add"
      : null;
  if (!action) return;
  const refuse = () => forbidden(action, "webhooks");
  if (
    actor.role !== "Owner" &&
    actor.role !== "Administrator" &&
    actor.role !== "Admin Integration"
  )
    return refuse();

  const verb = action === "destroy" ? "delete" : action === "add" ? "save" : "edit";
  const missing = () =>
    failure(404, "NotFoundError", `Resource not found error, cannot ${verb} webhook.`, {
      context:
        actor.role === "Admin Integration" ? "Webhook not found." : "Resource could not be found.",
    });
  const invalid = (context: string, extra: { property?: string; help?: string } = {}) =>
    failure(422, "ValidationError", `Validation error, cannot ${verb} webhook.`, {
      context,
      ...extra,
    });

  try {
    if (id && action === "destroy")
      return (await deleteWebhook(env.DB, actor.id, id)) ? respond(204, null) : missing();

    const body = await readBody(request);
    if (body instanceof Response) return body;
    const parsed = envelope.safeParse(body);
    if (!parsed.success) return invalid("Invalid webhook details.");
    const [{ integration_id, ...patch }] = parsed.data.webhooks;
    const { event, target_url } = patch;
    if (target_url !== undefined && !targetAllowed(env, target_url))
      return invalid("This webhook destination is not configured.");
    if (id) {
      if (!Object.keys(patch).length) return invalid("Missing webhook fields.");
      const hook = await editWebhook(env.DB, actor.id, id, patch);
      return hook ? respond(200, { webhooks: [hook] }) : missing();
    }

    const owner = actor.role === "Admin Integration" ? actor.id.integrationId : integration_id;
    if (!owner)
      return invalid(
        "Validation failed for 'integration_id'. You may only create webhooks with 'integration_id' when using session authentication.",
        { property: "integration_id" },
      );
    if (!event || !target_url) return invalid("Missing webhook event or target URL.");
    const hook = await addWebhook(env.DB, actor.id, {
      ...patch,
      integration_id: owner,
      event,
      target_url,
    });
    return hook ? respond(201, { webhooks: [hook] }) : refuse();
  } catch (error) {
    if (error instanceof WebhookInputError) {
      if (error.code === "duplicate")
        return invalid("Target URL has already been used for this event.");
      if (error.code === "integration")
        return invalid(
          "Validation failed for 'integration_id'. 'integration_id' value does not match any existing integration.",
          { help: "Provide the 'integration_id' of an existing integration." },
        );
      if (id && actor.role === "Admin Integration")
        return failure(403, "NoPermissionError", `Permission error, cannot ${verb} webhook.`, {
          context: `You do not have permission to ${action} this webhook. You may only ${action} webhooks that belong to the authenticated integration. Check the supplied Admin API Key.`,
        });
      return refuse();
    }
    // D1 diagnostics may contain the signing secret and full target URL.
    return failure(500, "InternalServerError", "Could not manage the webhook.");
  }
}

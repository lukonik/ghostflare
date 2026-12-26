import { createPostRepository } from "@ghostflare/database";
import { listNewsletters } from "@ghostflare/database/members";
import { siteTitle } from "@ghostflare/database/staff";
import { failure, readBody, respond } from "../auth/http";
import type { StaffIdentity } from "../auth/roles";
import type { StaffContext } from "../auth/staff";
import { unsubscribeUrl } from "../members/preferences";
import { submitTestEmail } from "./delivery";
import { renderEmail } from "./email";

export async function emailPreview(
  { request, env, origin }: StaffContext,
  actor: StaffIdentity,
  id: string,
) {
  const send = request.method === "POST";
  if (send && (actor.role === "Author" || actor.role === "Contributor"))
    return failure(
      403,
      "NoPermissionError",
      "You do not have permission to send_test_email email_previews",
    );

  // Ghost reads the audience from the POST body and returns controller
  // errors directly. GET wraps the same errors as preview read failures.
  const invalid = (context: string) =>
    send
      ? failure(422, "ValidationError", context)
      : failure(422, "ValidationError", "Validation error, cannot read email_preview.", {
          context,
        });
  const missing = (context: string) =>
    send
      ? failure(404, "NotFoundError", context)
      : failure(404, "NotFoundError", "Resource not found error, cannot read email_preview.", {
          context,
        });
  const body = send ? await readBody(request) : {};
  if (body instanceof Response) return body;
  const params = new URL(request.url).searchParams;
  const data = body as Record<string, unknown>;
  const option = (key: string) => {
    if (send) return data[key] ?? null;
    const values = params.getAll(key);
    return values.length > 1 ? values : params.get(key);
  };
  const status = option("member_status");
  const legacy = option("memberSegment");
  const tier = option("member_tier");
  const slug = option("newsletter");
  const fields = !send && params.get("fields");
  if (
    fields &&
    fields.split(",").some((field) => !["subject", "html", "plaintext"].includes(field))
  )
    return invalid("Validation (AllowedValues) failed for fields");
  if (status !== null && status !== "free" && status !== "paid")
    return invalid(
      send
        ? "member_status must be 'free' or 'paid'."
        : "Validation (AllowedValues) failed for member_status",
    );
  if (tier !== null && (typeof tier !== "string" || tier === ""))
    return invalid("member_tier must be a single tier slug.");
  if (legacy !== null && legacy !== "status:free" && legacy !== "status:-free")
    return invalid(
      "memberSegment is deprecated and only accepts 'status:free' or 'status:-free' — use member_status instead.",
    );
  if (slug !== null && typeof slug !== "string") return invalid("Expected one newsletter.");

  const [post, newsletters, site] = await Promise.all([
    createPostRepository(env.DB, "post").findById(id),
    listNewsletters(env.DB, true),
    siteTitle(env.DB),
  ]);
  if (!post) return missing("Post not found.");
  const newsletter = newsletters.find((row) =>
    slug ? row.slug === slug : row.status === "active",
  );
  if (!newsletter) return missing("Resource could not be found.");

  let testRecipient: string | undefined;
  if (send) {
    const emails = data.emails ?? [];
    if (!Array.isArray(emails) || emails.length === 0) return invalid("No emails provided.");
    if (emails.length > 1)
      return invalid("Too many emails provided. Maximum of 1 test email can be sent at once.");
    if (typeof emails[0] !== "string" || !emails[0]) return invalid("No emails provided.");
    testRecipient = emails[0];
  }
  const unsubscribe = new URL(unsubscribeUrl(env, "example-uuid"));
  unsubscribe.searchParams.set("newsletter", newsletter.uuid);
  let preview;
  try {
    preview = renderEmail(post, {
      origin,
      site,
      newsletter,
      unsubscribe: unsubscribe.href,
      testRecipient,
      status: status ?? (legacy === "status:free" ? "free" : legacy ? "paid" : null),
      tier,
    });
  } catch {
    // A link can become invalid only after substituting the example member.
    // Keep the post and the expanded URL out of error responses and logs.
    return invalid("Unable to render this post. Check email card content and links.");
  }
  if (!testRecipient) return respond(200, { email_previews: [preview] });
  const result = await submitTestEmail(env, testRecipient, preview, unsubscribe.href);
  if (result === "submitted") return respond(204, null);
  if (result === "unavailable")
    return invalid("Test delivery requires a local provider and an @example.test address.");
  // Do not expose the provider payload or retry an uncertain test send.
  return failure(
    result === "failed" ? 400 : result === "retry" ? 429 : 502,
    "EmailError",
    "Could not send test email.",
    {
      code: "BULK_EMAIL_SEND_FAILED",
    },
  );
}

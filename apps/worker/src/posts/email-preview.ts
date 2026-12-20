import { createPostRepository } from "@ghostflare/database";
import { listNewsletters } from "@ghostflare/database/members";
import { siteTitle } from "@ghostflare/database/staff";
import { failure, respond } from "../auth/http";
import type { StaffContext } from "../auth/staff";
import { unsubscribeUrl } from "../members/preferences";
import { renderEmail } from "./email";

const invalid = (context: string) =>
  failure(422, "ValidationError", "Validation error, cannot read email_preview.", { context });
const missing = (context: string) =>
  failure(404, "NotFoundError", "Resource not found error, cannot read email_preview.", {
    context,
  });

export async function emailPreview({ request, env, origin }: StaffContext, id: string) {
  const params = new URL(request.url).searchParams;
  const status = params.get("member_status");
  const legacy = params.get("memberSegment");
  const tier = params.get("member_tier");
  const slug = params.get("newsletter");
  const fields = params.get("fields");
  if (
    fields &&
    fields.split(",").some((field) => !["subject", "html", "plaintext"].includes(field))
  )
    return invalid("Validation (AllowedValues) failed for fields");
  if (
    params.getAll("member_status").length > 1 ||
    (status !== null && status !== "free" && status !== "paid")
  )
    return invalid("Validation (AllowedValues) failed for member_status");
  if (params.getAll("member_tier").length > 1 || tier === "")
    return invalid("member_tier must be a single tier slug.");
  if (
    params.getAll("memberSegment").length > 1 ||
    (legacy !== null && legacy !== "status:free" && legacy !== "status:-free")
  )
    return invalid(
      "memberSegment is deprecated and only accepts 'status:free' or 'status:-free' — use member_status instead.",
    );
  if (params.getAll("newsletter").length > 1) return invalid("Expected one newsletter.");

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

  const unsubscribe = new URL(unsubscribeUrl(env, "example-uuid"));
  unsubscribe.searchParams.set("newsletter", newsletter.uuid);
  let preview;
  try {
    preview = renderEmail(post, {
      origin,
      site,
      newsletter,
      unsubscribe: unsubscribe.href,
      status: status ?? (legacy === "status:free" ? "free" : legacy ? "paid" : null),
      tier,
    });
  } catch {
    // A link can become invalid only after substituting the example member.
    // Keep the post and the expanded URL out of error responses and logs.
    return invalid("Unable to render this post. Check email card content and links.");
  }
  return respond(200, { email_previews: [preview] });
}

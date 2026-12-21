import { listNewsletters } from "@ghostflare/database/members";
import {
  getEmail,
  getPostEmail,
  getPostEmails,
  retryEmail,
  type Email,
  type NewsletterSend,
} from "@ghostflare/database/newsletters";
import type { Post } from "@ghostflare/database";
import { failure, forbidden, respond } from "../auth/http";
import { recipientSegments } from "../auth/newsletter-filter";
import type { StaffIdentity } from "../auth/roles";
import type { StaffContext, StaffEnv } from "../auth/staff";
import { deliveryEnabled, enqueueEmail } from "./delivery";

const unavailable = () =>
  failure(422, "ValidationError", "Newsletter delivery requires a local test provider.");

// Only editPost accepts newsletter options. The first publication fixes
// the audience. Subsequent saves cannot replace it or send a second edition.
export async function publicationEmail(
  env: StaffEnv,
  params: URLSearchParams,
  post: Post | null,
  status?: Post["status"],
): Promise<NewsletterSend | Response | undefined> {
  if (!params.has("newsletter") && !params.has("email_segment")) return;
  const slug = params.get("newsletter");
  if (
    !slug ||
    params.getAll("newsletter").length !== 1 ||
    params.getAll("email_segment").length > 1 ||
    post?.type !== "post" ||
    status !== "published"
  )
    return failure(422, "ValidationError", "Choose one newsletter when publishing a post.");
  if (!deliveryEnabled(env)) return unavailable();
  const filter = params.get("email_segment") ?? "all";
  const segments = filter === "all" ? undefined : recipientSegments(filter);
  if (filter !== "all" && !segments)
    return failure(
      400,
      "BadRequestError",
      "The email segment parameter doesn't contain a valid filter",
    );
  if (await getPostEmail(env.DB, post.id)) return;
  if (post.status !== "draft")
    return failure(422, "ValidationError", "Only a draft can start a newsletter.");
  const newsletter = (await listNewsletters(env.DB)).find((n) => n.slug === slug);
  if (!newsletter)
    return failure(422, "EmailError", "The post does not have a newsletter relation");
  return { id: newsletter.id, filter, audience: { newsletterSlug: slug, segments } };
}

// Explicit projection: submission errors and accounting are not provider
// bounce events. Never return a personalized message, address or link.
function serializeEmail(email: Email) {
  return {
    id: email.id,
    uuid: email.uuid,
    post_id: email.post_id,
    newsletter_id: email.newsletter_id,
    subject: email.subject,
    recipient_filter: email.recipient_filter,
    status: email.status,
    error: email.error,
    error_data: null,
    email_count: email.email_count,
    csd_email_count: null,
    delivered_count: email.delivered_count,
    opened_count: email.opened_count,
    failed_count: email.delivery_failed_count,
    track_clicks: email.track_clicks,
    track_opens: email.track_opens,
    feedback_enabled: false,
    created_at: email.created_at,
    submitted_at: email.submitted_at,
    updated_at: email.updated_at,
    from: null,
    reply_to: null,
    source: null,
    source_type: "lexical",
    html: null,
    plaintext: null,
  };
}

export async function postNewsletters(env: StaffEnv, ids: string[]) {
  const emails = ids.length ? await getPostEmails(env.DB, ids) : new Map<string, Email>();
  const directory = emails.size ? await listNewsletters(env.DB, true) : [];
  return (postId: string) => {
    const email = emails.get(postId);
    return {
      count: { clicks: email?.clicked_count ?? 0 },
      email_segment: email?.recipient_filter ?? "all",
      email: email ? serializeEmail(email) : null,
      newsletter: email ? (directory.find((n) => n.id === email.newsletter_id) ?? null) : null,
    };
  };
}

export async function afterPublication(env: StaffEnv, postId: string, firstSend: boolean) {
  if (!deliveryEnabled(env)) return;
  const email = await getPostEmail(env.DB, postId);
  if (!email) return;
  if (firstSend && email.status === "pending") await enqueueEmail(env, email.id);
  // PostEmailHandler retries a known failure on republication only. A lost
  // retry race or an uncertain outcome must never roll back publication.
  if (!firstSend && email.can_retry && (await retryEmail(env.DB, email.id)))
    await enqueueEmail(env, email.id);
}

function sendingStatus(email: Email) {
  const done = email.status === "submitted";
  const processed = email.submitted_count + email.skipped_count;
  const status =
    email.status === "pending" ? (processed ? "submitting" : "preparing") : email.status;
  return {
    id: email.id,
    sending: {
      status,
      progress: {
        completed: done ? email.email_count : processed,
        total: done ? email.email_count : email.preflight_email_count,
        estimated_seconds_remaining: done ? 0 : null,
      },
      ...(status === "failed" ? { failed_during: "submitting", retryable: email.can_retry } : {}),
    },
  };
}

export async function adminEmail(
  ctx: StaffContext,
  staff: StaffIdentity,
  id: string,
  action?: string,
) {
  const { env, request } = ctx;
  const retry = action === "retry";
  if (request.method !== (retry ? "PUT" : "GET")) return;
  if (retry && (staff.role === "Contributor" || staff.role === "Author"))
    return forbidden("retry", "emails");
  const email = await getEmail(env.DB, id);
  if (!email) return failure(404, "NotFoundError", "Email not found.");
  if (action === "status") return respond(200, { email_statuses: [sendingStatus(email)] });
  if (!retry) return respond(200, { emails: [serializeEmail(email)] });
  if (!deliveryEnabled(env)) return unavailable();
  if (email.status === "failed" && email.unknown_count)
    return failure(
      400,
      "BadRequestError",
      "Cannot retry email because the delivery outcome is unknown",
      { code: "EMAIL_RETRY_UNKNOWN_OUTCOME" },
    );
  const pending = await retryEmail(env.DB, id);
  if (!pending)
    return failure(400, "BadRequestError", "Only failed emails can be retried", {
      code: "BULK_EMAIL_RETRY_NOT_FAILED",
    });
  await enqueueEmail(env, id);
  return respond(200, { emails: [serializeEmail(pending)] });
}

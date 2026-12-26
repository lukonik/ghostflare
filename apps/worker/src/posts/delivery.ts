import type { MessageBatch } from "@cloudflare/workers-types";
import { listNewsletters, type Newsletter } from "@ghostflare/database/members";
import {
  claimDelivery,
  dueEmails,
  finishDelivery,
  hasDueDelivery,
  registerNewsletterLinks,
  type Delivery,
} from "@ghostflare/database/newsletters";
import { siteTitle } from "@ghostflare/database/staff";
import type { StaffEnv } from "../auth/staff";
import { unsubscribeUrl } from "../members/preferences";
import { renderEmail, renderTrackedEmail } from "./email";

type Configured = StaffEnv &
  Required<Pick<StaffEnv, "ADMIN_ORIGIN" | "BULK_MAIL_URL" | "NEWSLETTER_QUEUE">>;

// Only the disposable provider can receive a payload. Never fall back to
// staff mail, use an address from a request or follow provider redirects.
export function deliveryEnabled(env: StaffEnv): env is Configured {
  if (!env.NEWSLETTER_QUEUE || !env.ADMIN_ORIGIN || !env.BULK_MAIL_URL || !env.BETTER_AUTH_SECRET)
    return false;
  const local = (value: string, path: string) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return (
      url.protocol === "http:" &&
      url.hostname === "127.0.0.1" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.pathname === path
    );
  };
  return local(env.ADMIN_ORIGIN, "/") && local(env.BULK_MAIL_URL, "/bulk-mail/");
}

// A queue message is only a wake-up signal. D1 owns the work until each
// recipient has an outcome, including if the producer loses its response.
export async function enqueueEmail(env: StaffEnv, emailId: string, delaySeconds = 0) {
  if (!deliveryEnabled(env)) return;
  try {
    await env.NEWSLETTER_QUEUE.send({ emailId }, { delaySeconds });
  } catch {
    // The post is committed. Let the minute sweep recover this signal.
    console.warn("Newsletter enqueue failed. Pending work will be checked on the next tick.");
  }
}

export async function recoverEmails(env: StaffEnv) {
  if (!deliveryEnabled(env)) return;
  const ids = await dueEmails(env.DB);
  if (ids.length)
    await env.NEWSLETTER_QUEUE.sendBatch(ids.map((emailId) => ({ body: { emailId } })));
}

function unsubscribeHeaders(url: string) {
  return {
    unsubscribeUrl: url,
    headers: {
      "List-Unsubscribe": "<" + url + ">",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

async function envelope(env: Configured, job: Delivery, site: string, newsletter: Newsletter) {
  const { post, member } = job;
  const link = new URL(unsubscribeUrl(env, member.uuid));
  link.searchParams.set("newsletter", newsletter.uuid);
  const article = { ...post, tiers: post.tiers.map((slug) => ({ slug })) };
  const options = {
    origin: new URL(env.ADMIN_ORIGIN).origin,
    site,
    newsletter,
    member,
    unsubscribe: link.href,
  };
  const message = job.track_clicks
    ? await renderTrackedEmail(article, options, (urls) =>
        registerNewsletterLinks(env.DB, job, urls),
      )
    : renderEmail(article, options);
  return {
    to: member.email,
    trackOpens: job.track_opens,
    ...message,
    ...unsubscribeHeaders(link.href),
  };
}

const syntheticAddress = (email: string) => /^[a-z0-9._+-]+@example\.test$/i.test(email);

// Each deliberate test is a new, synchronous submission. It has no edition,
// queue job, tracking record or automatic retry.
export async function submitTestEmail(
  env: StaffEnv,
  to: string,
  message: ReturnType<typeof renderEmail>,
  unsubscribe: string,
) {
  if (!deliveryEnabled(env) || !syntheticAddress(to)) return "unavailable";
  const body = JSON.stringify({
    to,
    test: true,
    trackOpens: false,
    trackClicks: false,
    ...message,
    subject: "[TEST] " + message.subject,
    ...unsubscribeHeaders(unsubscribe),
  });
  return submitEnvelope(env, body, crypto.randomUUID());
}

async function submit(env: Configured, job: Delivery, site: string, newsletter?: Newsletter) {
  if (!newsletter || !syntheticAddress(job.member.email)) return "failed";
  let body: string;
  try {
    body = JSON.stringify(await envelope(env, job, site, newsletter));
  } catch {
    // Rendering failed before any request was made.
    return "failed";
  }
  return submitEnvelope(env, body, job.id);
}

async function submitEnvelope(env: Configured, body: string, messageId: string) {
  try {
    const response = await fetch(env.BULK_MAIL_URL, {
      method: "POST",
      body,
      headers: { "Content-Type": "application/json", "Idempotency-Key": messageId },
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
    });
    // Only explicit refusal proves this recipient was not accepted. A timeout,
    // missing receipt or broken connection can follow provider acceptance.
    if (response.status === 429) return "retry";
    if (response.status === 400 || response.status === 422) return "failed";
    if (response.ok) {
      const receipt = (await response.json()) as { id?: unknown };
      if (typeof receipt?.id === "string" && receipt.id) return "submitted";
    }
  } catch {
    // Leave the uncertain submission for reconciliation. Never log its body.
  }
  return "unknown";
}

export async function deliverEmails(batch: MessageBatch<{ emailId: string }>, env: StaffEnv) {
  if (!deliveryEnabled(env)) return;
  try {
    const [site, newsletters] = await Promise.all([siteTitle(env.DB), listNewsletters(env.DB)]);
    for (const {
      body: { emailId },
    } of batch.messages) {
      // Bound each job even when a single newsletter has a large audience.
      // Replayed or overlapping messages must win a fresh claim to send.
      let backoff = 0;
      for (let i = 0; i < 10; i++) {
        const job = await claimDelivery(env.DB, emailId);
        if (!job) break;
        const newsletter = newsletters.find((row) => row.id === job.newsletterId);
        const result = await submit(env, job, site, newsletter);
        const saved = await finishDelivery(env.DB, job, result);
        backoff = Math.max(backoff, saved?.retryAfterSeconds ?? 0);
      }
      if (await hasDueDelivery(env.DB, emailId)) await enqueueEmail(env, emailId);
      if (backoff) await enqueueEmail(env, emailId, backoff);
    }
  } catch {
    // D1 exceptions may include addresses, signed URLs or post content.
    throw new Error("Could not process the newsletter queue.");
  }
}

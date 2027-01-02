import { createHmac } from "node:crypto";
import {
  createPostRepository,
  findWebhooksByEvent,
  isWebhookCurrent,
  recordWebhookResult,
  sharingFields,
  type Post,
  type ScheduledPublication,
  type SharingFields,
  type Tag,
  type WebhookTarget,
} from "@ghostflare/database";
import type { StaffEnv } from "../auth/staff";
import { serializeTag } from "../posts/tags";
import { postPayload } from "./payload";
import { targetAllowed, type postEvents } from "./target";

type PostEvent = (typeof postEvents)[number];

// Post.onSaved, onUpdated and onDestroyed run after a successful commit.
// The D1 revision can advance even when no editorial field has changed.
export function eventsFor(before: Post | null, after: Post | null): PostEvent[] {
  if (!after)
    return before?.status === "published" ? ["post.unpublished", "post.deleted"] : ["post.deleted"];
  if (!before)
    return after.status === "published" ? ["post.added", "post.published"] : ["post.added"];
  if (before.status === "published" && after.status !== "published")
    return ["post.unpublished", "post.edited"];
  if (before.status !== "published" && after.status === "published")
    return ["post.published", "post.edited"];
  const changed = (Object.keys(before) as (keyof Post)[]).some((key) => {
    if (
      key === "updatedAt" ||
      key === "publishedBy" ||
      key === "primaryTag" ||
      key === "primaryAuthor"
    )
      return false;
    if (key === "tags" || key === "authors" || key === "tiers")
      return (
        before[key].length !== after[key].length ||
        before[key].some((row, i) => row.id !== after[key][i]?.id)
      );
    return before[key] !== after[key];
  });
  if (!changed) return [];
  return after.status === "published" ? ["post.published.edited", "post.edited"] : ["post.edited"];
}

async function send(env: StaffEnv, hook: WebhookTarget, body: string) {
  if (!targetAllowed(env, hook.target_url) || !(await isWebhookCurrent(env.DB, hook))) return;
  const headers = new Headers({
    "Content-Type": "application/json",
    "Content-Version": "v6.85",
    "User-Agent":
      env.WEBHOOK_ALLOW_INTERNAL === "true"
        ? "Ghost/6.85 (https://github.com/TryGhost/Ghost)"
        : "Ghost(https://github.com/TryGhost/Ghost)",
  });
  if (hook.secret) {
    const timestamp = Date.now().toString();
    const signature = createHmac("sha256", hook.secret)
      .update(body)
      .update(timestamp)
      .digest("hex");
    headers.set("X-Ghost-Signature", `sha256=${signature}, t=${timestamp}`);
  }

  let status: number | null = null;
  let error: string | null = null;
  const signal = AbortSignal.timeout(2000);
  try {
    const response = await fetch(hook.target_url, {
      method: "POST",
      body,
      headers,
      signal,
      redirect: "manual",
    });
    // The alternate transport reports the received status even when the
    // body times out. The request deadline covers headers and body together.
    if (env.WEBHOOK_ALLOW_INTERNAL === "true") status = response.status;
    if (response.body) await response.body.pipeTo(new WritableStream(), { signal });
    // Ghost 6.85's default request-external leaves a failed response's
    // status on error.response. Only its alternate transport exposes 410
    // to the trigger, which removes the destination in that case.
    if (response.ok) status = response.status;
    else error = "Request failed: ERR_NON_2XX_3XX_RESPONSE";
  } catch {
    error = signal.aborted ? "Request failed: ETIMEDOUT" : "Request failed: unknown";
  }
  await recordWebhookResult(env.DB, hook, status, error);
}

function failed() {
  // Never log URLs, signatures, payloads or D1 parameters.
  console.warn("Could not complete a webhook delivery.");
}

export async function notifyTagChange(env: StaffEnv, before: Tag | null, saved: Tag) {
  // A leading # overrides public input. Neither side may expose an internal tag.
  if (!env.ADMIN_ORIGIN || saved.visibility !== "public") return;
  if (before && (before.id !== saved.id || before.visibility !== "public")) return;
  try {
    const previous: Record<string, string | null> = {};
    if (before) {
      // Ghost selects changed model columns, excluding computed URLs and post counts.
      const sharing = Object.keys(sharingFields(before)) as (keyof SharingFields)[];
      for (const key of ["name", "slug", "description", ...sharing] as const) {
        if (before[key] !== saved[key]) previous[key] = before[key];
      }
      if (!Object.keys(previous).length) return;
      previous.updated_at = before.updatedAt;
    }
    const event = before ? "tag.edited" : "tag.added";
    const hooks = await findWebhooksByEvent(env.DB, event);
    if (!hooks.length) return;
    const current = serializeTag(saved, new URL(env.ADMIN_ORIGIN).origin, true);
    const body = JSON.stringify({ event, tag: { current, previous } });
    for (const hook of hooks) await send(env, hook, body).catch(failed);
  } catch {
    failed();
  }
}

export async function notifyPostChange(
  env: StaffEnv,
  before: Post | null,
  after: Post | null,
  tiersSupplied = false,
) {
  try {
    if (!env.ADMIN_ORIGIN || (after ?? before)?.type !== "post") return;
    const events = eventsFor(before, after);
    const targets = await Promise.all(events.map((event) => findWebhooksByEvent(env.DB, event)));
    if (!targets.some((hooks) => hooks.length)) return;
    const post = await postPayload(
      env,
      new URL(env.ADMIN_ORIGIN).origin,
      before,
      after,
      tiersSupplied,
    );
    // Each trigger shares its JSON bytes across destinations. A failed
    // receiver or receipt write cannot prevent the next attempt.
    await Promise.all(
      targets.map(async (hooks, index) => {
        if (!hooks.length) return;
        const body = JSON.stringify({ event: events[index], post });
        for (const hook of hooks) await send(env, hook, body).catch(failed);
      }),
    );
  } catch {
    failed();
  }
}

export async function notifyScheduledPosts(env: StaffEnv, posts: ScheduledPublication[]) {
  const repo = createPostRepository(env.DB);
  for (const { id, updatedAt, previousUpdatedAt } of posts) {
    try {
      const saved = await repo.findById(id);
      // Never substitute a later edit or a withdrawn draft for the version
      // published by this tick.
      if (saved?.status !== "published" || saved.updatedAt !== updatedAt) continue;
      await notifyPostChange(
        env,
        { ...saved, status: "scheduled", updatedAt: previousUpdatedAt },
        saved,
      );
    } catch {
      failed();
    }
  }
}

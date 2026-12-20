import { z } from "zod";
import { failure, respond } from "./http";
import { account, publication, user } from "@ghostflare/database/staff";
import type { StaffContext } from "./staff";

const setupSchema = z.object({
  setup: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(191),
        email: z.email().toLowerCase(),
        password: z.string(),
        blogTitle: z
          .string()
          .trim()
          .min(1)
          .refine((title) => Array.from(title).length <= 150),
      }),
    )
    .length(1),
});

// ghost/core/server/lib/validate-password.ts
export function passwordError(password: string, email: string, title: string, host: string) {
  if (password.length > 256) return "Your password is too long.";
  if (Array.from(password).length < 10) return "Your password must be at least 10 characters long.";
  const insecure = "Sorry, you cannot use an insecure password.";
  const blocked = [
    "1234567890",
    "qwertyuiop",
    "qwertzuiop",
    "asdfghjkl;",
    "abcdefghij",
    "0987654321",
    "1q2w3e4r5t",
    "12345asdfg",
  ];
  if (
    blocked.includes(password) ||
    /password|ghost|passw0rd/i.test(password) ||
    [email, title.toLowerCase(), host, host + "/"].includes(password.toLowerCase())
  )
    return insecure;
  const counts = new Map<string, number>();
  for (const c of password.split("")) {
    const count = (counts.get(c) || 0) + 1;
    if (count >= password.length / 2) return insecure;
    counts.set(c, count);
  }
}

export function staffSlug(name: string, taken = new Set<string>()) {
  const full =
    name
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 185) || "user";
  const short = full === "ghost-owner" ? full : full.split("-")[0];
  if (!taken.has(short)) return short;
  let slug = full;
  for (let i = 2; taken.has(slug); i++) slug = `${full}-${i}`;
  return slug;
}

type Profile = Pick<
  typeof user.$inferSelect,
  "id" | "name" | "email" | "status" | "createdAt" | "updatedAt"
> & { lastSeen?: Date | null; slug?: string | null };

export function profile(person: Profile, origin: string) {
  const { id, name, email, status } = person;
  const slug = person.slug ?? staffSlug(name);
  return {
    id,
    name,
    slug,
    email,
    status,
    profile_image: null,
    cover_image: null,
    bio: null,
    website: null,
    location: null,
    facebook: null,
    twitter: null,
    threads: null,
    bluesky: null,
    mastodon: null,
    tiktok: null,
    youtube: null,
    instagram: null,
    linkedin: null,
    accessibility: '{"nightShift":"system"}',
    meta_title: null,
    meta_description: null,
    tour: null,
    comment_notifications: true,
    free_member_signup_notification: true,
    paid_subscription_started_notification: true,
    paid_subscription_canceled_notification: false,
    mention_notifications: true,
    recommendation_notifications: true,
    milestone_notifications: true,
    donation_notifications: true,
    gift_subscription_notifications: true,
    created_at: person.createdAt,
    updated_at: person.updatedAt,
    last_seen: person.lastSeen || null,
    url: `${origin}/author/${slug}/`,
  };
}

const alreadySetup = () => failure(403, "NoPermissionError", "Setup has already been completed.");

export async function setup(ctx: StaffContext, site = false, input?: object) {
  const { db, origin, request } = ctx;
  const existing = await db.select().from(publication).get();
  if (site)
    return respond(200, {
      site: {
        title: existing ? existing.title || null : "Ghost",
        description: existing ? existing.description || null : "Thoughts, stories and ideas",
        url: origin + "/",
      },
    });
  if (request.method === "GET") return respond(200, { setup: [{ status: !!existing }] });
  if (existing) return alreadySetup();

  const parsed = setupSchema.safeParse(input);
  if (!parsed.success) return failure(400, "BadRequestError", "Invalid setup data.");
  const [{ email, name, password, blogTitle }] = parsed.data.setup;
  const issue = passwordError(password, email, blogTitle, new URL(origin).host);
  if (issue) return failure(422, "ValidationError", issue);

  // Better Auth's independent user/account inserts cannot share a SQLite
  // transaction on D1. Use its password service and persist both in one batch.
  const hash = await (await ctx.auth.$context).password.hash(password);
  const now = new Date();
  const id = crypto.randomUUID().replaceAll("-", "").slice(0, 24);
  const owner = {
    id,
    name,
    slug: staffSlug(name),
    email,
    role: "Owner",
    status: "active",
    createdAt: now,
    updatedAt: now,
  };
  try {
    await db.batch([
      db.insert(publication).values({ id: 1, title: blogTitle }),
      db.insert(user).values(owner),
      db.insert(account).values({
        id: crypto.randomUUID(),
        accountId: id,
        userId: id,
        providerId: "credential",
        createdAt: now,
        updatedAt: now,
        password: hash,
      }),
    ]);
  } catch (error) {
    if (await db.select().from(publication).get()) return alreadySetup();
    throw error;
  }

  const result = respond(201, { users: [profile(owner, origin)] });
  result.headers.set("X-Cache-Invalidate", "/*");
  return result;
}

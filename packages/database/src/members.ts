import { integrationPermission, type AdminActor } from "./api-keys";
import type { D1Database } from "@cloudflare/workers-types";
import {
  and,
  count,
  desc,
  eq,
  exists,
  getTableColumns,
  gt,
  ne,
  not,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { integer, sqliteTable, text, type SQLiteColumn } from "drizzle-orm/sqlite-core";
import { newsletters } from "./newsletter-directory";
import { commentingState, type CommentingState } from "./member-commenting";
import {
  canEditMembers,
  grants,
  memberGrant,
  tiers,
  TierInputError,
  tierWriteError,
  type Tier,
} from "./tiers";
import { subscriptions, type PaidSubscription } from "./subscriptions";
export { browseContentNewsletters, listPortalNewsletters } from "./newsletter-directory";
export {
  applySubscriptionEvent,
  stripeMemberId,
  stripeTierId,
  stripeSubscriptionVersion,
  SubscriptionConflictError,
  type PaidSubscription,
  type SubscriptionEvent,
} from "./subscriptions";

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
};

export const user = sqliteTable("member_user", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  name: text("name").notNull(),
  image: text("image"),
  ...timestamps,
});

export const account = sqliteTable("member_account", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  providerId: text("provider_id").notNull(),
  accountId: text("account_id").notNull(),
  password: text("password"),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
  scope: text("scope"),
  ...timestamps,
});

export const session = sqliteTable("member_session", {
  id: text("id").primaryKey(),
  token: text("token").notNull().unique(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  ...timestamps,
});

export const verification = sqliteTable("member_verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull().unique(),
  uses: integer("uses").notNull().default(0),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  ...timestamps,
});

export const signingKey = sqliteTable("member_key", {
  id: integer("id").primaryKey(),
  kid: text("kid").notNull(),
  encryptedKey: text("encrypted_key").notNull(),
  publicKey: text("public_key").notNull(),
});

// SingleUseTokenProvider permits seven opens, with at most ten minutes
// between the first and last. A single conditional write holds across isolates.
export async function useLink(db: D1Database, identifier: string) {
  // Bind a pending signup or a pre-upgrade challenge on its first open.
  // A signup can find a reader created by another pending link, but changing
  // addresses retires any still unbound links for both of those addresses.
  return db
    .prepare(`UPDATE member_verification
    SET uses = uses + 1,
      expires_at = CASE WHEN json_type(value, '$.otcHash') = 'text'
        THEN expires_at ELSE MIN(expires_at, ?2 + 600000) END,
      value = CASE
        WHEN uses = 0 AND json_type(value, '$.otcHash') = 'text'
        THEN json_set(value, '$.linkExpiresAt', ?2 + 600000)
        WHEN json_type(value, '$.uuid') IS NULL
        AND json_extract(value, '$.action') IN ('signup', 'subscribe', 'signin')
        THEN json_set(value, '$.uuid', coalesce(
          (SELECT id FROM member_user WHERE email = json_extract(member_verification.value, '$.email')),
          ?3))
        ELSE value END
    WHERE identifier = ?1 AND expires_at >= ?2 AND uses < 7 AND json_valid(value)
      AND coalesce(json_extract(value, '$.linkExpiresAt'), ?2) >= ?2
    RETURNING value`)
    .bind(identifier, Date.now(), crypto.randomUUID())
    .first<string>("value");
}

// A failed useLink alone cannot distinguish expiry from a missing or used link.
export async function expiredUnusedLink(db: D1Database, identifier: string) {
  return db
    .prepare(`SELECT value FROM member_verification
    WHERE identifier = ?1 AND expires_at < ?2 AND uses = 0 AND json_valid(value)`)
    .bind(identifier, Date.now())
    .first<string>("value");
}

const matchingSignInCode = `identifier = ?1 AND json_valid(value)
      AND json_extract(value, '$.action') = 'signin'
      AND json_type(value, '$.otcHash') = 'text'
      AND (?3 IS NULL OR ?3 = json_extract(value, '$.uuid'))
      AND EXISTS (SELECT 1 FROM member_user
        WHERE id = json_extract(member_verification.value, '$.uuid')
          AND email = json_extract(member_verification.value, '$.email'))`;

// The expiry notice is only for an untouched challenge that still belongs to this reader.
export async function expiredSignInCode(db: D1Database, identifier: string, active?: string) {
  return db
    .prepare(`SELECT value FROM member_verification
    WHERE ${matchingSignInCode} AND expires_at < ?2 AND uses = 0`)
    .bind(identifier, Date.now(), active ?? null)
    .first<string>("value");
}

// A code has the full lifetime even if a mail scanner opened the link.
// Redeeming it retires both credentials in a single write across isolates.
export async function useSignInCode(db: D1Database, identifier: string, active?: string) {
  return db
    .prepare(`DELETE FROM member_verification
    WHERE ${matchingSignInCode} AND expires_at >= ?2 RETURNING value`)
    .bind(identifier, Date.now(), active ?? null)
    .first<string>("value");
}

export async function pruneMembers(db: D1Database) {
  const now = Date.now();
  await db.batch([
    db
      .prepare(
        "DELETE FROM member_session WHERE id IN (SELECT id FROM member_session WHERE expires_at < ? LIMIT 32)",
      )
      .bind(now),
    db
      .prepare(
        "DELETE FROM member_verification WHERE id IN (SELECT id FROM member_verification WHERE expires_at < ? LIMIT 32)",
      )
      .bind(now),
  ]);
}

export function memberStore(db: D1Database) {
  return drizzle(db, { schema: { user, account, session, verification, signingKey } });
}

const profile = sqliteTable("member_profile", {
  id: text().primaryKey(),
  uuid: text().notNull(),
  expertise: text(),
  commentingReason: text("commenting_reason"),
  commentingUntil: text("commenting_until"),
  email_disabled: integer({ mode: "boolean" }).notNull(),
  enable_comment_notifications: integer({ mode: "boolean" }).notNull(),
  enable_updates_and_announcements: integer({ mode: "boolean" }),
});

const links = sqliteTable("member_newsletters", {
  member: text("member_uuid").notNull(),
  newsletter: text("newsletter_id").notNull(),
});

export type Newsletter = typeof newsletters.$inferSelect;
export type MemberProfile = Omit<
  typeof profile.$inferSelect,
  "commentingReason" | "commentingUntil" | "email_disabled"
> &
  CommentingState & {
    name: string | null;
    email: string;
    email_suppression: { suppressed: boolean; info: null };
    avatar_image: string | null;
    created_at: string;
    updated_at: string;
    subscribed: boolean;
    newsletters: Newsletter[];
    tiers: Tier[];
    status: "free" | "comped" | "paid";
    complimentaryTier: Tier | null;
    paidSubscriptions: PaidSubscription[];
    granted_at: string | null;
  };

function newsletterOrder(order?: string) {
  // The unique name constraint is case-insensitive. Ghost orders names in binary order.
  const name = sql`newsletters.name collate binary`;
  if (order === "name asc") return [name];
  if (order === "name desc") return [desc(name)];
  return [newsletters.sort_order, newsletters.id];
}

export function listNewsletters(binding: D1Database, includeArchived = false, order?: string) {
  return drizzle(binding)
    .select()
    .from(newsletters)
    .where(includeArchived ? undefined : eq(newsletters.status, "active"))
    .orderBy(...newsletterOrder(order))
    .all();
}

// A disabled address is still subscribed. Only the active count excludes it.
const newsletterCounts = {
  members: sql<number>`(select count(*) from member_newsletters l
    where l.newsletter_id = newsletters.id)`,
  active_members: sql<number>`(select count(*) from member_newsletters l
    join member_profile p on p.uuid = l.member_uuid
    where l.newsletter_id = newsletters.id and p.email_disabled = 0)`,
  // The publication transaction replaces each schedule with its edition.
  posts: sql<number>`(select count(*) from scheduled_newsletters s
    where s.newsletter_id = newsletters.id) + (select count(*) from post_emails e
    join posts p on p.id = e.post_id where e.newsletter_id = newsletters.id)`,
};

export function newsletterDirectory(
  binding: D1Database,
  order?: string,
  counts: readonly (keyof typeof newsletterCounts)[] = ["active_members", "posts"],
) {
  return drizzle(binding)
    .select({
      ...getTableColumns(newsletters),
      count: Object.fromEntries(counts.map((key) => [key, newsletterCounts[key]])),
    })
    .from(newsletters)
    .orderBy(...newsletterOrder(order))
    .all();
}

export async function addNewsletter(
  binding: D1Database,
  input: Pick<Newsletter, "name" | "slug" | "description" | "subscribe_on_signup">,
  actorId: AdminActor,
) {
  const row = await drizzle(binding)
    .insert(newsletters)
    .select(sql`select lower(hex(randomblob(12))), ${crypto.randomUUID()}, ${input.name},
      ${input.slug}, ${input.description}, 'active', 'members', ${Number(input.subscribe_on_signup)},
      (select coalesce(max(sort_order), -1) + 1 from newsletters)
      where ${
        typeof actorId === "string"
          ? sql`exists (select 1 from staff_user where id = ${actorId} and status = 'active'
        and role in ('Owner', 'Administrator'))`
          : integrationPermission(actorId)
      }`)
    .returning()
    .get();
  return row ?? null;
}

export type NewsletterAudience = {
  newsletterSlug: string;
  paidOnly?: boolean;
  // Omitted selects everyone eligible. An empty selection matches nobody.
  segments?: readonly (
    | "free"
    | "nonFree"
    | "paid"
    | "comped"
    | { tierSlug: string }
    | { tierId: string }
  )[];
};

export type MemberSubscriptionFilter =
  | { value: "subscribed" | "unsubscribed" | "email-disabled"; exclude: boolean }
  | { value: "newsletter"; slug: string; exclude: boolean };

type BrowseMembers = {
  limit: number;
  offset: number;
  activeSubscribers?: boolean;
  subscription?: MemberSubscriptionFilter;
  order?: "id" | "email asc" | "email desc";
  status?: { value: MemberProfile["status"]; exclude: boolean };
  email?: string;
  search?: string;
  audience?: NewsletterAudience;
};

// Ghost's paid checkbox is status:-free. Exact status:paid excludes both
// staff grants and legacy complimentary plans, as in readProfiles below.
const nonFree = sql`exists (select 1 from member_access where member_uuid = ${profile.uuid})`;
const paying = sql`exists (select 1 from stripe_subscriptions where member_id = ${profile.id}
  and entitled and lower(coalesce(nickname, '')) <> 'complimentary')`;

export const recipientStatus = sql`case when ${paying} then 'paid' when ${nonFree} then 'comped' else 'free' end`;

function recipientSegments(segments: NewsletterAudience["segments"]) {
  if (!segments || (segments.includes("free") && segments.includes("nonFree"))) return;
  const matches: SQL[] = [];
  if (segments.includes("free")) matches.push(sql`not ${nonFree}`);
  if (segments.includes("nonFree")) return nonFree;
  if (segments.includes("paid")) matches.push(paying);
  if (segments.includes("comped")) matches.push(sql`(${nonFree} and not ${paying})`);

  // Use a bounded number of D1 parameters even for a large selection.
  const ids: string[] = [];
  const slugs: string[] = [];
  for (const segment of segments) {
    if (typeof segment !== "object") continue;
    if ("tierId" in segment) ids.push(segment.tierId);
    else slugs.push(segment.tierSlug);
  }
  if (ids.length || slugs.length) {
    matches.push(sql`exists (select 1 from member_access a join tiers t on t.id = a.tier_id
      where a.member_uuid = ${profile.uuid} and
        (t.id in (select value from json_each(${JSON.stringify(ids)}))
        or t.slug in (select value from json_each(${JSON.stringify(slugs)}))))`);
  }
  return or(...matches) ?? sql`0`;
}

export function newsletterRecipients({ newsletterSlug, paidOnly, segments }: NewsletterAudience) {
  // Check eligibility in the same snapshot as the count. A match on several
  // tiers or subscriptions still represents one person before pagination.
  return and(
    sql`member_profile.email_disabled = 0`,
    sql`exists (select 1 from member_newsletters l join newsletters n on n.id = l.newsletter_id
      where l.member_uuid = ${profile.uuid} and n.slug = ${newsletterSlug} and n.status = 'active'
        and (n.visibility = 'members' or (n.visibility = 'paid' and ${nonFree})))`,
    paidOnly ? nonFree : undefined,
    recipientSegments(segments),
  );
}

// Page the people before joining their subscriptions. Both the rows and count
// come from the same D1 snapshot, even on a page past the last result.
async function readProfiles(
  binding: D1Database,
  filter: SQL | undefined,
  { limit, offset, order }: BrowseMembers,
  includeArchived = false,
) {
  const db = drizzle(binding);
  // Use the same order to select the page and return its rows.
  function memberOrder(columns: Record<"id" | "email" | "created_at", SQLiteColumn>) {
    if (order === "id") return [columns.id];
    if (order === "email asc") return [columns.email];
    if (order === "email desc") return [desc(columns.email)];
    return [desc(columns.created_at), desc(columns.id)];
  }
  const page = db
    .select({
      ...getTableColumns(profile),
      email: user.email,
      name: user.name,
      avatar_image: user.image,
      created_at: user.createdAt,
      updated_at: user.updatedAt,
    })
    .from(profile)
    .innerJoin(user, eq(profile.uuid, user.id))
    .where(filter)
    .orderBy(memberOrder)
    .limit(limit)
    .offset(offset)
    .as("person");
  // D1 batch returns rows keyed by column name. Read people and newsletters
  // separately so their id, uuid and name columns cannot overwrite each other.
  const [people, choices, memberships, paid, [summary]] = await db.batch([
    db.select().from(page).orderBy(memberOrder),
    db
      .select({ member: links.member, ...getTableColumns(newsletters) })
      .from(page)
      .innerJoin(links, eq(page.uuid, links.member))
      .innerJoin(newsletters, eq(links.newsletter, newsletters.id))
      .where(includeArchived ? undefined : eq(newsletters.status, "active"))
      .orderBy(newsletters.sort_order, newsletters.id),
    db
      .select({
        member: grants.member,
        granted_at: grants.granted_at,
        tier: getTableColumns(tiers),
      })
      .from(page)
      .innerJoin(grants, eq(page.uuid, grants.member))
      .innerJoin(tiers, eq(grants.tier, tiers.id)),
    db
      .select({
        subscription: {
          ...getTableColumns(subscriptions),
          currency: sql<string>`${subscriptions.currency}`.as("plan_currency"),
          localPriceId:
            sql<string>`(select id from stripe_prices where price_id = ${subscriptions.priceId})`.as(
              "local_price_id",
            ),
        },
        tier: getTableColumns(tiers),
        member: page.uuid,
      })
      .from(page)
      .innerJoin(subscriptions, eq(page.id, subscriptions.memberId))
      .innerJoin(tiers, eq(subscriptions.tierId, tiers.id))
      .where(sql`${subscriptions.status} not in ('incomplete', 'incomplete_expired')`)
      // members_resolved_subscription prioritizes active subscriptions,
      // then the most recently recorded one, regardless of later updates.
      .orderBy(desc(subscriptions.entitled), desc(sql`stripe_subscriptions.rowid`)),
    db
      .select({ total: count() })
      .from(profile)
      .innerJoin(user, eq(profile.uuid, user.id))
      .where(filter),
  ]);
  const members = new Map<string, MemberProfile>();
  for (const {
    commentingReason,
    commentingUntil,
    email_disabled: suppressed,
    ...person
  } of people) {
    members.set(person.uuid, {
      ...person,
      ...commentingState(commentingReason, commentingUntil),
      email_suppression: { suppressed, info: null },
      name: person.name || null,
      created_at: person.created_at.toISOString(),
      updated_at: person.updated_at.toISOString(),
      subscribed: false,
      newsletters: [],
      tiers: [],
      status: "free",
      granted_at: null,
      complimentaryTier: null,
      paidSubscriptions: [],
    });
  }
  for (const { member: uuid, tier, granted_at } of memberships) {
    const member = members.get(uuid)!;
    member.status = "comped";
    member.tiers.push(tier);
    member.complimentaryTier = tier;
    member.granted_at = granted_at;
  }
  for (const { member: uuid, subscription, tier } of paid) {
    const member = members.get(uuid)!;
    const { memberId: _memberId, tierId, ...details } = subscription;
    member.paidSubscriptions.push({ ...details, tier });
    if (details.entitled) {
      // A legacy Stripe complimentary price is already a subscription.
      // It must not create a second synthetic plan or mask a paid plan.
      if (member.status !== "paid")
        member.status = details.nickname?.toLowerCase() === "complimentary" ? "comped" : "paid";
      if (!member.tiers.some((item) => item.id === tierId)) member.tiers.push(tier);
    }
  }
  for (const { member: uuid, ...newsletter } of choices) {
    const member = members.get(uuid)!;
    // Ghost keeps an archived association in the reader's round trip. Admin
    // shows active ones only and derives its subscribed flag from those.
    if (newsletter.status === "active") member.subscribed = true;
    member.newsletters.push(newsletter);
  }
  return { members: [...members.values()], total: summary.total };
}

function directorySubscription(filter: MemberSubscriptionFilter) {
  const { value, exclude } = filter;
  if (value === "email-disabled") return eq(profile.email_disabled, !exclude);
  const scope = value === "newsletter" ? sql`n.slug = ${filter.slug}` : sql`n.status = 'active'`;
  const selected = sql`exists (
    select 1 from member_newsletters l join newsletters n on n.id = l.newsletter_id
    where l.member_uuid = ${profile.uuid} and ${scope})`;
  const membership = value === "unsubscribed" ? not(selected) : selected;
  // Disabled readers match neither positive choice, so they match both exclusions.
  const matches = sql`(${profile.email_disabled} = 0 and ${membership})`;
  return exclude ? not(matches) : matches;
}

export function browseMembers(binding: D1Database, options: BrowseMembers) {
  const { email, search, audience, status } = options;
  const compareStatus = status?.exclude ? ne : eq;
  const filter = and(
    options.activeSubscribers
      ? directorySubscription({ value: "subscribed", exclude: false })
      : undefined,
    options.subscription && directorySubscription(options.subscription),
    audience && newsletterRecipients(audience),
    // A standalone directory filter also includes readers without an active newsletter.
    status && compareStatus(recipientStatus, status.value),
    email === undefined ? undefined : eq(user.email, email),
    search
      ? sql`(instr(lower(${user.name}), lower(${search})) or instr(lower(${user.email}), lower(${search})))`
      : undefined,
  );
  return readProfiles(binding, filter, options);
}

export async function getMember(binding: D1Database, id: string) {
  const result = await readProfiles(binding, eq(profile.id, id), { limit: 1, offset: 0 });
  return result.members[0] ?? null;
}

export async function getMemberByUuid(binding: D1Database, uuid: string) {
  const result = await readProfiles(binding, eq(profile.uuid, uuid), { limit: 1, offset: 0 }, true);
  return result.members[0] ?? null;
}

// The Admin ID addresses a profile. Only the corresponding reader UUID owns
// these sessions, even when a staff account has the same email address.
export async function revokeMemberSessions(binding: D1Database, actor: AdminActor, id: string) {
  const db = drizzle(binding);
  const allowed = canEditMembers(actor);
  const target = sql`select uuid from member_profile where id = ${id}`;
  // Resolve the result in the same transaction as the guarded delete. A
  // repeat request for a known member succeeds even with no sessions left.
  const [[result]] = await db.batch([
    db
      .select({
        allowed: allowed.mapWith(Boolean),
        found: sql`exists (${target})`.mapWith(Boolean),
      })
      .from(sql`(select 1)`),
    db.delete(session).where(and(allowed, sql`user_id = (${target})`)),
  ]);
  if (!result.allowed) return "forbidden";
  return result.found ? "revoked" : "missing";
}

const memberComments = sqliteTable("comments", {
  memberId: text("member_id"),
  status: text().notNull(),
});

// Disable and optionally hide only the member's published comments. A role
// change or a failure while hiding must not leave a partial restriction.
export async function setMemberCommenting(
  binding: D1Database,
  staffId: AdminActor,
  memberId: string,
  restriction: { reason: string; expires_at?: string | null; hide_comments?: boolean } | null,
) {
  const db = drizzle(binding);
  const [saved] = await db.batch([
    db
      .update(profile)
      .set({
        commentingReason: restriction?.reason ?? null,
        commentingUntil: restriction?.expires_at ?? null,
      })
      .where(and(eq(profile.id, memberId), canEditMembers(staffId)))
      .returning({ id: profile.id }),
    db
      .update(user)
      .set({ updatedAt: sql`max(updated_at + 1, ${Date.now()})` })
      .where(sql`changes() = 1 and id = (select uuid from member_profile where id = ${memberId})`),
    ...(restriction?.hide_comments
      ? [
          db
            .update(memberComments)
            .set({ status: "hidden" })
            .where(
              and(
                sql`changes() = 1`,
                eq(memberComments.memberId, memberId),
                eq(memberComments.status, "published"),
              ),
            ),
        ]
      : []),
  ]);
  return saved.length ? getMember(binding, memberId) : null;
}

const defaults = sql`status = 'active' and subscribe_on_signup = 1 and visibility = 'members'`;

// Check the staff role in the same batch as the grant or revocation.
export async function setMemberTiers(
  binding: D1Database,
  memberId: string,
  ids: string[],
  actorId: AdminActor,
) {
  const db = drizzle(binding);
  const person = sql`select uuid from member_profile where id = ${memberId} and ${canEditMembers(actorId)}`;
  const eligible = sql`select uuid from (${person}) where not exists (
    select 1 from stripe_access where member_uuid = uuid)`;
  const [, , people] = await db
    .batch([
      memberGrant(db, eligible, ids),
      db
        .update(user)
        .set({ updatedAt: sql`max(updated_at + 1, ${Date.now()})` })
        .where(sql`id = (${person}) and changes() = 1`),
      db
        .select({ tier: sql<string | null>`tier_id` })
        .from(sql`(${person}) left join stripe_access on member_uuid = uuid`),
    ])
    .catch(tierWriteError);
  // Echoing the same product is harmless, but editing the complimentary
  // list must never change or outlive an active paid subscription.
  if (people.some(({ tier }: { tier: string | null }) => tier && !ids.includes(tier)))
    throw new TierInputError(
      "Cannot delete a non-comped Product from a Member, because it has an active Subscription for the same product",
    );
  return people.length > 0;
}

function initialNewsletters(ids?: string[]) {
  return ids === undefined
    ? defaults
    : sql`status = 'active' and id in (select value from json_each(${JSON.stringify(ids)}))`;
}

// Keep member creation and the complimentary grant atomic. No login session,
// payment, email or verification is implied by a staff action.
export async function addAdminMember(
  binding: D1Database,
  input: { email: string; name: string | null; tiers: string[]; newsletters?: string[] },
  actorId: AdminActor,
) {
  const db = drizzle(binding);
  const uuid = crypto.randomUUID();
  const person = sql`select uuid from member_profile where uuid = ${uuid}`;
  const now = Date.now();
  await db
    .batch([
      db.insert(user)
        .select(sql`select ${uuid}, ${input.email}, 0, ${input.name ?? ""}, null, ${now}, ${now}
        where ${canEditMembers(actorId)}`),
      memberGrant(db, person, input.tiers),
      db.insert(links).select(sql`select ${uuid}, id from newsletters
        where ${initialNewsletters(input.newsletters)} and exists (${person})`),
    ])
    .catch(tierWriteError);
  return getMemberByUuid(binding, uuid);
}

// Only after verification. A second open or a concurrent signup cannot reset
// a reader's choices. Only the new user id can receive the initial memberships.
export async function registerMember(
  binding: D1Database,
  input: { email: string; name: string; newsletters?: string[] },
  id: string = crypto.randomUUID(),
) {
  const db = drizzle(binding);
  const now = new Date();
  const selected = initialNewsletters(input.newsletters);
  await db.batch([
    db
      .insert(user)
      .values({
        id,
        email: input.email,
        name: input.name,
        emailVerified: true,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing(),
    db.insert(links).select(sql`select ${id}, id from newsletters where ${selected}
      and changes() = 1`),
  ]);
}

// This flow covers free members only. Even an inactive provider customer
// needs a separate update path to keep its billing address in sync.
function canChangeEmail(uuid: string, oldEmail: string) {
  return and(
    eq(user.id, uuid),
    eq(user.email, oldEmail),
    sql`exists (select 1 from member_profile p where p.uuid = ${uuid}
      and not exists (select 1 from member_access where member_uuid = p.uuid)
      and not exists (select 1 from stripe_customers where member_id = p.id))`,
  );
}

export async function emailChangeSource(binding: D1Database, uuid: string, oldEmail: string) {
  return drizzle(binding)
    .select({ updatedAt: user.updatedAt })
    .from(user)
    .where(canChangeEmail(uuid, oldEmail))
    .get();
}

type EmailChange = { uuid: string; oldEmail: string; email: string; version: number };

function matchesEmailChange({ uuid, oldEmail, email, version }: EmailChange) {
  return and(
    canChangeEmail(uuid, oldEmail),
    eq(user.updatedAt, new Date(version)),
    sql`not exists (select 1 from member_user where email = ${email} and id <> ${uuid})`,
  );
}

// Only report expiry if the link would otherwise still match the account.
export async function isCurrentEmailChange(binding: D1Database, change: EmailChange) {
  const current = await drizzle(binding)
    .select({ id: user.id })
    .from(user)
    .where(matchesEmailChange(change))
    .get();
  return !!current;
}

// Recheck eligibility, the original member version and destination address
// in the write itself. A stale link must never select a new owner by email.
export async function confirmMemberEmail(binding: D1Database, change: EmailChange) {
  const { email, oldEmail } = change;
  const db = drizzle(binding);
  const update = db
    .update(user)
    .set({ email, emailVerified: true, updatedAt: sql`max(updated_at + 1, ${Date.now()})` })
    .where(matchesEmailChange(change))
    .returning({ uuid: user.id });
  const [saved] = await db.batch([
    update,
    db.delete(verification).where(sql`changes() = 1 and expires_at >= ${Date.now()}
      and json_valid(value) and json_type(value, '$.uuid') is null
      and json_extract(value, '$.email') collate nocase in (${oldEmail}, ${email})`),
  ]);
  return saved.length > 0;
}

function hasMemberSession(db: DrizzleD1Database, uuid: string, sessionId: string, now: Date) {
  return exists(
    db
      .select({ id: session.id })
      .from(session)
      .where(and(eq(session.id, sessionId), eq(session.userId, uuid), gt(session.expiresAt, now))),
  );
}

// Recheck the session and address in the write. A reassigned address must
// never let an old session restore email for either member.
export async function allowMemberEmail(
  binding: D1Database,
  uuid: string,
  email: string,
  sessionId: string,
) {
  const db = drizzle(binding);
  const active = hasMemberSession(db, uuid, sessionId, new Date());
  const current = db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.id, uuid), eq(user.email, email), active));
  const saved = await db
    .update(profile)
    .set({ email_disabled: false })
    .where(eq(profile.uuid, current))
    .returning({ uuid: profile.uuid })
    .get();
  return !!saved;
}

export type MemberChanges = Partial<
  Pick<
    MemberProfile,
    | "name"
    | "expertise"
    | "enable_comment_notifications"
    | "enable_updates_and_announcements"
    | "subscribed"
  >
> & {
  newsletters?: string[];
  removeNewsletterUuid?: string;
};

// The caller supplies either a verified signed-link identity or a live
// Better Auth session. Check the latter again inside every batched write.
export async function editMember(
  binding: D1Database,
  uuid: string,
  changes: MemberChanges,
  sessionId?: string,
) {
  const db = drizzle(binding);
  // Use one expiry boundary for the whole batch. Every statement must
  // either apply the change or leave the member completely untouched.
  const now = new Date();
  const allowed =
    sessionId === undefined
      ? exists(db.select({ id: user.id }).from(user).where(eq(user.id, uuid)))
      : hasMemberSession(db, uuid, sessionId, now);
  const updatedAt = sql`max(updated_at + 1, ${now.getTime()})`;
  const person = db
    .update(user)
    .set({
      name: changes.name === null ? "" : changes.name,
      updatedAt,
    })
    .where(and(eq(user.id, uuid), allowed))
    .returning({ id: user.id });
  const { expertise, enable_comment_notifications, enable_updates_and_announcements } = changes;
  const writes = [];
  if (
    expertise !== undefined ||
    enable_comment_notifications !== undefined ||
    enable_updates_and_announcements !== undefined
  ) {
    writes.push(
      db
        .update(profile)
        .set({ expertise, enable_comment_notifications, enable_updates_and_announcements })
        .where(and(eq(profile.uuid, uuid), allowed)),
    );
  }
  const ids = changes.newsletters ?? (changes.subscribed === false ? [] : undefined);
  if (ids !== undefined || changes.removeNewsletterUuid) {
    const remove = changes.removeNewsletterUuid
      ? sql`uuid = ${changes.removeNewsletterUuid}`
      : sql`id not in (select value from json_each(${JSON.stringify(ids)}))`;
    writes.push(
      db
        .delete(links)
        .where(
          and(
            eq(links.member, uuid),
            allowed,
            sql`newsletter_id in (select id from newsletters where status = 'active' and ${remove})`,
          ),
        ),
    );
  }
  if (ids?.length || (ids === undefined && changes.subscribed === true)) {
    // The legacy flag restores defaults only if no active choices remain.
    const chosen = ids
      ? sql`status = 'active' and id in (select value from json_each(${JSON.stringify(ids)}))`
      : sql`${defaults} and not exists (select 1 from member_newsletters l
          join newsletters n on l.newsletter_id = n.id where l.member_uuid = ${uuid} and n.status = 'active')`;
    writes.push(
      db
        .insert(links)
        .select(sql`select ${uuid}, id from newsletters
      where ${chosen} and ${allowed}`)
        .onConflictDoNothing(),
    );
  }
  const fieldCount = Object.keys(changes).length;
  const singleEdit =
    fieldCount === 1 &&
    (changes.name !== undefined ||
      changes.newsletters !== undefined ||
      enable_comment_notifications !== undefined);
  // Portal's Unsubscribe from all emails clears both preferences in one PUT.
  const unsubscribeAll =
    fieldCount === 2 && changes.newsletters?.length === 0 && enable_comment_notifications === false;
  if (sessionId !== undefined && (singleEdit || unsubscribeAll)) {
    // Match the pre-edit row so returning to an old address cannot revive a
    // stale link. Roll back the version too if a preference write fails.
    const pending = db
      .update(verification)
      .set({
        value: sql`json_set(value, '$.version',
          (select ${updatedAt} from member_user where id = ${uuid}))`,
      })
      .where(
        and(
          allowed,
          sql`expires_at >= ${now.getTime()} and uses < 7 and json_valid(value)
            and json_extract(value, '$.action') = 'updateEmail'
            and json_extract(value, '$.uuid') = ${uuid}
            and (json_extract(value, '$.oldEmail'), json_extract(value, '$.version')) =
              (select email, updated_at from member_user where id = ${uuid})`,
        ),
      );
    const [, changed] = await db.batch([pending, person, ...writes]);
    return changed.length > 0;
  }
  const [changed] = await db.batch([person, ...writes]);
  return changed.length > 0;
}

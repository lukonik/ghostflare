import { afterEach, beforeEach, expect, test } from "vitest";
import {
  addTier,
  createPostRepository,
  editTier,
  getTier,
  listTiers,
  publicRevision,
  setMemberTiers,
  TierInputError,
} from "../src";
import {
  addAdminMember,
  browseMembers,
  getMember,
  getMemberByUuid,
  registerMember,
} from "../src/members";
import { content } from "./content";
import {
  databaseRuntime,
  newsletterFixture,
  migrate,
  migrateThroughAuthors,
  migrateThroughPreferences,
  migrateThroughWebhooks,
  type TestDatabase,
} from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
const publication = "INSERT INTO publication (id,title) VALUES (1,'Harbor')";
const offer = {
  name: "Lighthouse",
  currency: "usd",
  monthly_price: 1,
  benefits: ["Night crossing", "Guide"],
};
const person = { name: "Dana", email: "dana@example.test" };
const preview = "<p>Šibenik ⛴</p>";
const draft = {
  id: "1",
  slug: "harbor",
  title: "Harbor notes",
  authorId: "owner",
  ...content("Secret"),
  html: preview + '<!--members-only--><img src="/private.jpg">Secret<!--members-only-->',
};
async function upgrade() {
  await migrate(db, "0016_tiers.sql");
  await migrate(db, "0017_paid_subscriptions.sql");
  await migrate(db, "0018_newsletter_audience.sql");
  await migrate(db, "0019_newsletter_delivery.sql");
  await migrate(db, "0020_comments.sql");
  await migrate(db, "0021_analytics.sql");
  await migrateThroughWebhooks(db);
}

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migrateThroughAuthors(db);
  await migrateThroughPreferences(db);
});

afterEach(async () => runtime.dispose());

test("failed upgrade rolls back, retry keeps published metadata, schedule, relations and existing readers free", async () => {
  await db.prepare(publication).run();
  await registerMember(db, person);
  const now = "2027-01-01T00:00:00.000Z";
  await db.batch([
    db
      .prepare(`INSERT INTO posts (id,uuid,title,slug,author_id,lexical,html,visibility,status,created_at,updated_at,published_at,published_by,featured,feature_image,custom_excerpt,twitter_image)
      VALUES ('1','a','One','one','owner','{}','Secret','paid','published',?,?,?,'owner',1,'cover.jpg','Preview','social.jpg'),
             ('2','b','Two','two','owner','{}','Two','members','scheduled',?,?,?,null,0,null,null,null)`)
      .bind(now, now, now, now, now, now),
    db.prepare("INSERT INTO posts_authors VALUES ('1','owner',0), ('2','owner',0)"),
    db
      .prepare(
        "INSERT INTO tags (id,name,slug,visibility,created_at,updated_at) VALUES ('tag','Tag','tag','public',?,?)",
      )
      .bind(now, now),
    db.prepare("INSERT INTO posts_tags VALUES ('1','tag',0)"),
    db.prepare("INSERT INTO post_emails VALUES ('1','daily','pending')"),
  ]);
  const before = await publicRevision(db);
  const snapshot = async () =>
    (
      await db.batch<Record<string, unknown>>(
        ["posts", "posts_authors", "posts_tags", "post_emails", "member_newsletters"].map(
          (table) => {
            // Migration 0019 adds delivery fields to the original intent.
            const fields = table === "post_emails" ? "post_id,newsletter_id,status" : "*";
            return db.prepare("SELECT " + fields + " FROM " + table + " ORDER BY 1");
          },
        ),
      )
    ).map((r) => r.results);
  const saved = await snapshot();
  await db
    .prepare(
      "CREATE TRIGGER fail_restore BEFORE INSERT ON posts_tags BEGIN SELECT RAISE(ABORT,'restore failed'); END",
    )
    .run();
  await expect(upgrade()).rejects.toThrow("restore failed");
  expect(await snapshot()).toEqual(saved);
  expect(await publicRevision(db)).toBe(before);
  await db.prepare("DROP TRIGGER fail_restore").run();
  await upgrade();
  const [posts, ...relations] = saved;
  expect(await snapshot()).toEqual([
    posts.map((row) => ({ ...row, email_subject: null })),
    ...relations,
  ]);
  expect(await db.prepare("PRAGMA foreign_key_check").first()).toBeNull();
  expect(await publicRevision(db)).not.toBe(before);
  const [member] = (await browseMembers(db, { limit: 10, offset: 0 })).members;
  expect(member).toMatchObject({
    ...person,
    subscribed: true,
    status: "free",
    tiers: [],
    granted_at: null,
  });
  expect(await createPostRepository(db).findPublicById("1", member)).toMatchObject({
    access: false,
    html: "",
    custom_excerpt: "Preview",
  });
  expect((await listTiers(db))[1].name).toBe("Harbor");
});

test("a publication with a blank title upgrades with the default product name", async () => {
  await db.prepare("INSERT INTO publication (id, title) VALUES (1, '')").run();
  await upgrade();
  expect((await listTiers(db))[1]).toMatchObject({
    name: "Default Product",
    slug: "default-product",
  });
});

test("tier definitions keep stable slugs, ordered benefits and prices, and rotate the public cache only on success", async () => {
  await upgrade();
  await db.prepare(publication).run();
  await db.prepare("UPDATE publication SET title='Updated'").run();
  const [free, paid] = await listTiers(db);
  expect(free).toMatchObject({
    name: "Free",
    slug: "free",
    type: "free",
    monthly_price: null,
    benefits: [],
  });
  expect(paid).toMatchObject({
    name: "Harbor",
    slug: "default-product",
    type: "paid",
    active: true,
    monthly_price: 500,
    yearly_price: 5000,
    currency: "USD",
  });
  const before = await publicRevision(db);
  expect(await addTier(db, offer, "writer")).toBeNull();
  expect(await editTier(db, paid.id, { name: "Unsafe" }, "writer")).toBeNull();
  for (const change of [
    { monthly_price: -25 },
    { yearly_price: 1.25 },
    { monthly_price: 10000000000 },
    { currency: "US" },
    { name: "x".repeat(192) },
  ])
    await expect(addTier(db, { ...offer, ...change }, "owner")).rejects.toThrow(TierInputError);
  await expect(editTier(db, free.id, { trial_days: 5 }, "owner")).rejects.toThrow(TierInputError);
  expect(await publicRevision(db)).toBe(before);
  const made = await Promise.all([addTier(db, offer, "owner"), addTier(db, offer, "owner")]);
  expect(made.map((t) => t!.slug).sort()).toEqual(["lighthouse", "lighthouse-2"]);
  const added = made[0]!;
  expect(added).toMatchObject({ ...offer, currency: "USD", yearly_price: 5000, updated_at: null });
  expect(await getTier(db, added.id)).toEqual(added);
  const changed = await publicRevision(db);
  expect(changed).not.toBe(before);
  const renamed = await editTier(
    db,
    added.id,
    { name: "Beacon", slug: "changed", active: false, trial_days: 3 },
    "owner",
  );
  expect(renamed).toMatchObject({
    name: "Beacon",
    slug: added.slug,
    active: false,
    benefits: offer.benefits,
    trial_days: 3,
  });
  expect(await publicRevision(db)).not.toBe(changed);
  expect(await listTiers(db)).not.toContainEqual(renamed);
  expect(await listTiers(db, true)).toContainEqual(renamed);
});

test("staff grants are atomic, idempotent and separate from newsletters and staff identity", async () => {
  await upgrade();
  await db.prepare("UPDATE staff_user SET role='Super Editor' WHERE id='writer'").run();
  const [free, paid] = await listTiers(db);
  const second = (await addTier(db, offer, "owner"))!;
  const create = (tiers: string[], actor = "writer") =>
    addAdminMember(db, { ...person, tiers }, actor);
  expect(await create([paid.id], "guest")).toBeNull();
  for (const ids of [[free.id], ["unknown"], [paid.id, second.id]])
    await expect(create(ids)).rejects.toThrow(TierInputError);
  expect(await db.prepare("SELECT * FROM member_user").first()).toBeNull();
  const member = (await create([paid.id]))!;
  expect(member).toMatchObject({
    ...person,
    status: "comped",
    tiers: [paid],
    subscribed: true,
    granted_at: expect.any(String),
  });
  await expect(create([])).rejects.toThrow(TierInputError);
  expect(await setMemberTiers(db, member.id, [paid.id], "writer")).toBe(true);
  expect(await getMember(db, member.id)).toEqual(member);
  await db.prepare("UPDATE staff_user SET role='Editor' WHERE id='writer'").run();
  expect(await setMemberTiers(db, member.id, [], "writer")).toBe(false);
  await editTier(db, second.id, { active: false }, "owner");
  await expect(setMemberTiers(db, member.id, [second.id], "owner")).rejects.toThrow(
    "Cannot use archived Tiers",
  );
  expect(await getMemberByUuid(db, member.uuid)).toEqual(member);
  expect(await db.prepare("SELECT * FROM member_session").first()).toBeNull();
  await editTier(db, second.id, { active: true }, "owner");
  expect(await setMemberTiers(db, member.id, [second.id], "owner")).toBe(true);
  expect((await getMember(db, member.id))!.updated_at > member.updated_at).toBe(true);
  expect(await setMemberTiers(db, member.id, [], "owner")).toBe(true);
  expect(await setMemberTiers(db, member.id, [], "owner")).toBe(true);
  expect(await getMember(db, member.id)).toMatchObject({
    status: "free",
    granted_at: null,
    tiers: [],
    newsletters: member.newsletters,
  });
  expect(
    (await db.prepare("SELECT tier_id, action FROM member_tier_events ORDER BY id").all()).results,
  ).toEqual([
    { tier_id: paid.id, action: "added" },
    { tier_id: paid.id, action: "removed" },
    { tier_id: second.id, action: "added" },
    { tier_id: second.id, action: "removed" },
  ]);
});

test.each(["post", "page"] as const)(
  "%s readers get only the first preview until the current grant matches",
  async (type) => {
    await upgrade();
    const posts = createPostRepository(db, type);
    const [free, paid] = await listTiers(db);
    const second = (await addTier(db, offer, "owner"))!;
    const member = (await addAdminMember(db, { ...person, tiers: [], newsletters: [] }, "owner"))!;
    const reader = { uuid: member.uuid };
    const saved = await posts.create(
      { ...draft, visibility: "tiers", tiers: [free.id, second.id, second.id] },
      "owner",
    );
    expect(saved.tiers).toEqual([second]);
    expect(await posts.findByUuid(saved.uuid)).toEqual(saved);
    expect(await posts.findPublicById(saved.id)).toBeNull();
    expect(await posts.listAdmin(1, 1)).toMatchObject({ rows: [{ tiers: [second] }] });
    const check = async (access: boolean) => {
      const detail = await posts.findPublicBySlug(saved.slug, reader);
      expect(detail).toMatchObject({ access, html: access ? draft.html : preview });
      expect(detail).not.toHaveProperty("lexical");
      const page = await posts.listPublic({ page: 1, limit: 2, reader });
      expect(page).toEqual({ total: 1, posts: [detail] });
      const anonymous = await posts.findPublicBySlug(saved.slug, "anonymous");
      expect(anonymous).toMatchObject({ access: false, html: preview });
      expect(JSON.stringify(anonymous)).not.toContain("private.jpg");
    };
    await check(false);
    await setMemberTiers(db, member.id, [paid.id], "owner");
    await check(false);
    await setMemberTiers(db, member.id, [second.id], "owner");
    await check(true);
    const related = () =>
      posts.listPublic({ reader: { ...reader, omitTiers: true }, page: 1, limit: 1 });
    expect(await related()).toMatchObject({ posts: [{ access: false, html: preview }] });
    await editTier(db, second.id, { active: false }, "owner");
    await check(true);
    const version = await publicRevision(db);
    const next = (await posts.edit(saved.id, saved.updatedAt, { tiers: [paid.id] }))!;
    expect(await publicRevision(db)).not.toBe(version);
    await check(false);
    expect(await posts.edit(saved.id, saved.updatedAt, { tiers: [second.id] })).toBeNull();
    await check(false);
    const empty = (await posts.edit(saved.id, next.updatedAt, { tiers: [] }))!;
    await check(false);
    const all = (await posts.edit(saved.id, empty.updatedAt, { visibility: "paid" }))!;
    await check(true);
    expect(await related()).toMatchObject({ posts: [{ access: true, html: draft.html }] });
    await setMemberTiers(db, member.id, [], "owner");
    await check(false);
    const members = (await posts.edit(saved.id, all.updatedAt, { visibility: "members" }))!;
    await check(true);
    await posts.edit(saved.id, members.updatedAt, { visibility: "public" });
    expect(await posts.findPublicById(saved.id, "anonymous")).toMatchObject({
      access: true,
      html: draft.html,
    });
  },
);

test.each(["post", "page"] as const)(
  "%s card visibility follows the current reader independently of the post grant",
  async (type) => {
    await upgrade();
    const repo = createPostRepository(db, type);
    const [, paid] = await listTiers(db);
    const member = (await addAdminMember(db, { ...person, tiers: [], newsletters: [] }, "owner"))!;
    const reader = { uuid: member.uuid };
    function gated(link: string, nonMember: boolean, segment: string) {
      return `<!--kg-gated-block:begin nonMember:${nonMember} memberSegment:"${segment}" -->${link}<!--kg-gated-block:end-->`;
    }
    const card = '<a href="/free/">Free timetable</a>';
    const paidCard = '<a href="/paid/">Cabin timetable</a>';
    const guest = '<a href="/visit/">Visitor pass</a>';
    const members = '<a href="/account/">Member pass</a>';
    const guestFree = '<a href="/day/">Day ticket</a>';
    const guestPaid = '<a href="/season/">Season ticket</a>';
    const blocks = [
      gated(guest, true, ""),
      gated(members, false, "status:free,status:-free"),
      gated(card, false, "status:free"),
      gated(paidCard, false, "status:-free"),
      gated(guestFree, true, "status:free"),
      gated(guestPaid, true, "status:-free"),
    ];
    const boundary = "<!--members-only-->";
    const html = preview + blocks.join("") + boundary + [...blocks].reverse().join("") + "Cabin";
    const publicPreview = preview + guest + guestFree + guestPaid;
    const saved = await repo.create({ ...draft, visibility: "paid", html }, "owner");
    expect((await repo.findById(saved.id))?.html).toBe(html);
    expect(await repo.findPublicById(saved.id, { uuid: "unknown" })).toMatchObject({
      access: false,
      html: publicPreview,
    });
    const check = async (access: boolean, expected: string) => {
      const detail = await repo.findPublicById(saved.id, reader);
      expect(detail).toMatchObject({ access, html: expected });
      const list = await repo.listPublic({
        page: 1,
        limit: 1,
        reader: { ...reader, omitTiers: true },
      });
      expect(list.posts).toEqual([detail]);
      const keyed =
        type === "post"
          ? await repo.findContentById(saved.id)
          : await repo.findContentPage({ id: saved.id });
      expect(keyed).toMatchObject({ access: false, html: publicPreview });
    };
    await check(false, preview + members + card + guestFree);
    await setMemberTiers(db, member.id, [paid.id], "owner");
    await check(
      true,
      preview +
        members +
        paidCard +
        guestPaid +
        boundary +
        guestPaid +
        paidCard +
        members +
        "Cabin",
    );
    await setMemberTiers(db, member.id, [], "owner");
    await check(false, preview + members + card + guestFree);
  },
);

test("a failed tier assignment rolls back content, tags, bylines, email and public revision", async () => {
  await upgrade();
  const newsletter = await newsletterFixture(db);
  const posts = createPostRepository(db);
  const [, paid] = await listTiers(db);
  await expect(
    posts.create({ ...draft, visibility: "tiers", tiers: ["missing"] }, "owner"),
  ).rejects.toThrow(TierInputError);
  expect(await posts.findById(draft.id)).toBeNull();
  const saved = await posts.create({ ...draft, visibility: "tiers", tiers: [paid.id] });
  const revision = await publicRevision(db);
  await expect(
    posts.edit(saved.id, saved.updatedAt, {
      tiers: [paid.id, "missing"],
      title: "Lost",
      status: "published",
      newsletter,
      authorIds: ["writer"],
      tags: [{ name: "Lost" }],
    }),
  ).rejects.toThrow(TierInputError);
  expect(await posts.findById(saved.id)).toEqual(saved);
  expect(await db.prepare("SELECT * FROM tags").first()).toBeNull();
  expect(await db.prepare("SELECT * FROM post_emails").first()).toBeNull();
  expect(await publicRevision(db)).toBe(revision);
});

test("large UTF-8 bodies and more than 100 tiers round trip without exposing protected HTML", async () => {
  await upgrade();
  await db
    .prepare(`INSERT INTO tiers (id, name,slug,type,currency,monthly_price,yearly_price)
    SELECT 't'||key,'Tier '||key,'tier-'||key,'paid','USD',500,5000 FROM json_each(?)`)
    .bind(JSON.stringify(Array(101).fill(null)))
    .run();
  const ids = (await listTiers(db))
    .filter((t) => t.type === "paid")
    .map((t) => t.id)
    .reverse();
  const posts = createPostRepository(db);
  const large = content("Šibenik ⛴ ".repeat(60), 1140);
  const saved = await posts.create(
    { ...draft, ...large, visibility: "tiers", tiers: ids },
    "owner",
  );
  expect((await posts.findById(saved.id))?.tiers.map((t) => t.id)).toEqual(ids);
  expect((await posts.findPublicById(saved.id, "anonymous"))?.html).toBe("");
  const member = (await addAdminMember(db, { ...person, tiers: [ids.at(-1)!] }, "owner"))!;
  expect((await posts.findPublicById(saved.id, member))?.html === large.html).toBe(true);
});

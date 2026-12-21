import { content } from "./content";
import { databaseRuntime, newsletterFixture, migratePosts, type TestDatabase } from "./d1";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  createPostRepository,
  listPostRevisions,
  publicRevision,
  sharingFields,
  type Draft,
} from "../src";

let runtime: ReturnType<typeof databaseRuntime>;
let binding: TestDatabase;
let repository: ReturnType<typeof createPostRepository>;

beforeEach(async () => {
  runtime = databaseRuntime();
  binding = await runtime.getD1Database("DB");
  await migratePosts(binding);
  repository = createPostRepository(binding);
});

afterEach(async () => {
  vi.useRealTimers();
  await runtime.dispose();
});

const draft: Draft = {
  id: "1",
  authorId: "owner",
  title: "Harbor notes",
  slug: "harbor-notes",
  ...content("The morning ferry leaves at seven."),
};

test("webhook history captures the editor, version cutoff and successful newsletter publication", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const original = await repository.create({ ...draft, revisionAuthorId: "guest" });
  const newsletter = await newsletterFixture(binding);
  const publish = {
    status: "published",
    publisherId: "writer",
    revisionAuthorId: "writer",
    newsletter,
  } as const;
  await expect(
    repository.edit(draft.id, original.updatedAt, {
      ...publish,
      revisionAuthorId: "missing",
    }),
  ).rejects.toThrow(/FOREIGN KEY/);
  expect(await binding.prepare("select count(*) as n from post_emails").first("n")).toBe(0);
  expect(await repository.findById(draft.id)).toEqual(original);
  const live = (await repository.edit(draft.id, original.updatedAt, publish))!;
  expect(await binding.prepare("select count(*) as n from post_emails").first("n")).toBe(1);
  // Same clock and same proposed version. The stale writer must not take credit.
  expect(
    await repository.edit(draft.id, original.updatedAt, { ...publish, revisionAuthorId: "owner" }),
  ).toBeNull();
  const edited = (await repository.edit(draft.id, live.updatedAt, {
    ...content("Late"),
    revisionAuthorId: "owner",
  }))!;
  const withdrawn = (await repository.edit(draft.id, edited.updatedAt, {
    status: "draft",
    revisionAuthorId: "writer",
  }))!;
  const revisions = await listPostRevisions(binding, draft.id, withdrawn.updatedAt);
  expect(revisions).toMatchObject([
    {
      author_id: "guest",
      reason: "initial_revision",
      lexical: draft.lexical,
      post_status: "draft",
      created_at: original.updatedAt,
      created_at_ts: Date.parse(original.updatedAt),
    },
    { author_id: "writer", reason: "published", lexical: draft.lexical, post_status: "published" },
    { author_id: "owner", reason: "published", lexical: edited.lexical, post_status: "published" },
    { author_id: "writer", reason: "unpublished", lexical: edited.lexical, post_status: "draft" },
  ]);
  expect(await listPostRevisions(binding, draft.id, live.updatedAt)).toEqual(revisions.slice(0, 2));
  await repository.remove(draft.id, withdrawn.updatedAt);
  expect(await listPostRevisions(binding, draft.id, withdrawn.updatedAt)).toEqual([]);
});

test("only changed drafts older than ten minutes get background revisions, with 25 retained per post", async () => {
  const start = Date.parse("2027-01-01T00:00:00.000Z");
  vi.useFakeTimers({ toFake: ["Date"] }).setSystemTime(start);
  const saved = await repository.create(draft);
  vi.setSystemTime(start + 600_000);
  const edited = (await repository.edit(draft.id, saved.updatedAt, { title: "New title" }))!;
  expect(await listPostRevisions(binding, draft.id, edited.updatedAt)).toHaveLength(1);
  const later = (await repository.edit(draft.id, edited.updatedAt, { featured: true }))!;
  vi.setSystemTime(start + 1_300_000);
  const unchanged = (await repository.edit(draft.id, later.updatedAt, { featured: false }))!;
  expect(await listPostRevisions(binding, draft.id, unchanged.updatedAt)).toMatchObject([
    { reason: "initial_revision" },
    { reason: "background_save", title: edited.title, created_at: later.updatedAt },
  ]);
  let current = unchanged;
  for (let i = 0; i < 26; i++) {
    current = (await repository.edit(draft.id, current.updatedAt, {
      title: String(i),
      status: "published",
    }))!;
  }
  const history = await listPostRevisions(binding, draft.id, current.updatedAt);
  expect(history.map((revision) => revision.title)).toEqual(
    Array.from({ length: 25 }, (_, i) => String(i + 1)),
  );
});

test("a newsletter subject follows versioned post edits and stays out of public and sharing fields", async () => {
  const saved = await repository.create({ ...draft, email_subject: "Harbor news" });
  expect((await repository.findById(saved.id))?.email_subject).toBe("Harbor news");
  const subject = "船".repeat(300);
  const changed = (await repository.edit(saved.id, saved.updatedAt, { email_subject: subject }))!;
  expect(await repository.edit(saved.id, saved.updatedAt, { email_subject: null })).toBeNull();
  await expect(
    repository.edit(saved.id, changed.updatedAt, { email_subject: subject + "!" }),
  ).rejects.toThrow();
  expect((await repository.listAdmin(1, 1)).rows[0].email_subject).toBe(subject);
  const live = (await repository.edit(saved.id, changed.updatedAt, { status: "published" }))!;
  expect(live.email_subject).toBe(subject);
  expect(sharingFields(live)).not.toHaveProperty("email_subject");
  expect(await repository.findPublicById(saved.id)).not.toHaveProperty("email_subject");
  expect((await repository.listPublic({ page: 1, limit: 1 })).posts[0]).not.toHaveProperty(
    "email_subject",
  );
  await repository.edit(saved.id, live.updatedAt, { email_subject: null });
  expect((await repository.findById(saved.id))?.email_subject).toBeNull();
  expect(await binding.prepare("SELECT * FROM post_emails").first()).toBeNull();
  const pages = createPostRepository(binding, "page");
  await expect(
    pages.create({ ...draft, id: "page", slug: "page", email_subject: "Page" }),
  ).rejects.toThrow();
});

test.each(["post", "page"] as const)(
  "%s feature metadata survives partial saves and stays visible with a gated body",
  async (type) => {
    const repo = createPostRepository(binding, type);
    const image = {
      featureImage: "/content/images/harbor.jpg",
      featureImageAlt: "Šibenik harbor at dawn",
    };
    const before = await publicRevision(binding);
    const saved = await repo.create({ ...draft, ...image, visibility: "members" });
    expect(await repo.findByUuid(saved.uuid)).toMatchObject(image);
    expect(await repo.listAdmin(1, 1)).toMatchObject({ rows: [image] });
    expect(await repo.findPublicById(saved.id, "member")).toBeNull();
    expect(await publicRevision(binding)).toBe(before);

    const live = (await repo.edit(saved.id, saved.updatedAt, { status: "published" }))!;
    const published = await publicRevision(binding);
    expect(live).toMatchObject(image);
    expect(await repo.findPublicBySlug(saved.slug)).toBeNull();
    expect(await repo.findPublicBySlug(saved.slug, "member")).toMatchObject({
      ...image,
      html: draft.html,
    });
    expect(await repo.listPublic({ page: 1, limit: 1, reader: "anonymous" })).toMatchObject({
      posts: [{ ...image, html: "" }],
    });

    const featureImage = "https://images.example.test/ferry.jpg?size=large&v=2";
    const edited = (await repo.edit(saved.id, live.updatedAt, { featureImage }))!;
    const changed = await publicRevision(binding);
    expect(changed).not.toBe(published);
    expect(await repo.edit(saved.id, live.updatedAt, { featureImage: null })).toBeNull();
    expect(await publicRevision(binding)).toBe(changed);
    expect(await repo.findPublicById(saved.id, "anonymous")).toMatchObject({
      ...image,
      featureImage,
      html: "",
    });
    const cleaned = (await repo.edit(saved.id, edited.updatedAt, { featureImageAlt: null }))!;
    expect(cleaned).toMatchObject({ featureImage, featureImageAlt: null });
    await repo.edit(saved.id, cleaned.updatedAt, { featureImage: null });
    expect(await repo.findById(saved.id)).toMatchObject({
      featureImage: null,
      featureImageAlt: null,
    });
  },
);

test("feature image length limits count characters and a failed edit preserves both fields", async () => {
  const image = {
    featureImage: "/content/images/".padEnd(2000, "a"),
    featureImageAlt: "船".repeat(191),
  };
  const saved = await repository.create({ ...draft, ...image }, "owner");
  const before = await publicRevision(binding);
  for (const patch of [
    { featureImage: image.featureImage + "a" },
    { featureImageAlt: image.featureImageAlt + "船" },
  ]) {
    await expect(repository.edit(saved.id, saved.updatedAt, patch)).rejects.toMatchObject({
      cause: { message: expect.stringContaining("CHECK constraint") },
    });
  }
  expect(await repository.findPublicById(saved.id)).toMatchObject(image);
  expect(await repository.findById(saved.id)).toEqual(saved);
  expect(await publicRevision(binding)).toBe(before);
});

test("reopens and edits a private draft, publishes to the web only, then withdraws", async () => {
  const created = await repository.create(draft);
  expect(created).toMatchObject({ ...draft, status: "draft", publishedAt: null });
  expect(await repository.findById(draft.id)).toEqual(created);
  expect(await repository.findPublicBySlug(draft.slug)).toBeNull();

  const document = JSON.parse(draft.lexical);
  const src = "/content/images/ferry.jpg";
  document.root.children.push({
    type: "image",
    version: 1,
    src,
    width: 640,
    height: 480,
    title: "",
    alt: "Šibenik ⛴",
    caption: "",
    cardWidth: "regular",
    href: "",
  });
  const card = {
    lexical: JSON.stringify(document),
    html: draft.html + `<figure><img src="${src}" alt="Šibenik ⛴"></figure>`,
  };
  const edited = await repository.edit(draft.id, created.updatedAt, card);
  expect(await repository.findById(draft.id)).toMatchObject(card);
  const post = await repository.edit(draft.id, edited!.updatedAt, {
    status: "published",
    publisherId: "editor",
  });
  expect(post).toMatchObject({ ...card, publishedAt: post!.updatedAt, publishedBy: "editor" });
  const visible = await repository.findPublicBySlug(draft.slug);
  expect(visible).toMatchObject({ id: draft.id, html: card.html });
  expect(visible).not.toHaveProperty("lexical");
  expect(visible).not.toHaveProperty("uuid");
  expect(await binding.prepare("SELECT * FROM post_emails").first()).toBeNull();
  await repository.edit(draft.id, post!.updatedAt, { status: "draft" });
  expect(await repository.findPublicBySlug(draft.slug)).toBeNull();
});

test("author filters count only matching posts and stale deletes cannot remove reassigned work", async () => {
  const own = await repository.create(draft);
  const other = await repository.create(
    { ...draft, id: "2", authorId: "writer", slug: "monday" },
    "editor",
  );
  expect(other).toMatchObject({
    status: "published",
    publishedBy: "editor",
    publishedAt: other.createdAt,
  });
  const reassigned = await repository.edit(own.id, own.updatedAt, { authorId: "writer" });
  expect(reassigned?.authorId).toBe("writer");
  expect(await repository.remove(own.id, own.updatedAt)).toBeUndefined();
  expect(await repository.listAdmin(1, 1, undefined, "owner")).toEqual({ rows: [], total: 0 });
  expect(await repository.listAdmin(1, 1, "draft", "writer")).toMatchObject({
    rows: [{ id: own.id }],
    total: 1,
  });
  expect((await repository.listAdmin(2, 1, undefined, "writer")).total).toBe(2);
  expect(await repository.remove(own.id, reassigned!.updatedAt)).toEqual({ id: own.id });
  expect(await repository.findById(own.id)).toBeNull();
  expect(await repository.findById(other.id)).toEqual(other);
});

test("round-trips a large UTF-8 post exactly and rejects an oversized replacement", async () => {
  const large = content("Šibenik ⛴ ".repeat(60), 1140);
  const bytes = (value: string) => Buffer.byteLength(value, "utf8");
  expect(bytes(large.lexical)).toBe(1_097_910);
  expect(bytes(large.html)).toBe(897_180);
  const saved = await repository.create({ ...draft, ...large });
  const [initial] = await listPostRevisions(binding, draft.id, saved.updatedAt);
  expect(initial.lexical === large.lexical).toBe(true);
  const reopened = await repository.findById(draft.id);
  expect(reopened?.lexical === large.lexical).toBe(true);
  expect(reopened?.html === large.html).toBe(true);
  // The URL and alt meet their character limits but together exceed the row's UTF-8 budget.
  await expect(
    repository.edit(draft.id, saved.updatedAt, {
      featureImage: "/content/images/" + "岸".repeat(1500) + ".jpg",
      featureImageAlt: "船".repeat(191),
      authorIds: ["writer"],
      tags: [{ name: "Port" }],
    }),
  ).rejects.toMatchObject({ cause: { message: expect.stringContaining("post_size_with_image") } });
  // The overrides fit their individual limits, but the UTF-8 body and
  // metadata together no longer fit the scheduled row.
  await expect(
    repository.edit(draft.id, saved.updatedAt, {
      status: "scheduled",
      publishedAt: "2027-01-01T00:00:00.000Z",
      custom_excerpt: "岸".repeat(300),
      meta_description: "船".repeat(500),
      og_description: "船".repeat(500),
      twitter_description: "船".repeat(500),
    }),
  ).rejects.toMatchObject({
    cause: { message: expect.stringContaining("post_size_with_metadata") },
  });
  await expect(
    repository.edit(draft.id, saved.updatedAt, {
      meta_description: "船".repeat(500),
      og_description: "船".repeat(500),
      twitter_description: "船".repeat(400),
      email_subject: "船".repeat(300),
    }),
  ).rejects.toMatchObject({
    cause: { message: expect.stringContaining("post_size_with_subject") },
  });
  expect(await repository.findById(draft.id)).toEqual(saved);
  expect(await binding.prepare("SELECT * FROM tags").first()).toBeNull();
  const oversized = content("Šibenik ⛴ ".repeat(60), 1160);
  await expect(
    repository.edit(draft.id, saved.updatedAt, { ...oversized, status: "published" }),
  ).rejects.toMatchObject({
    cause: { message: expect.stringContaining("post_size") },
  });
  expect(await repository.findById(draft.id)).toEqual(saved);
  expect(await repository.findPublicBySlug(draft.slug)).toBeNull();
  const published = await repository.edit(saved.id, saved.updatedAt, { status: "published" });
  expect(published?.lexical === large.lexical).toBe(true);
  expect((await repository.findPublicBySlug(draft.slug))?.html === large.html).toBe(true);
});

test("only one concurrent edit wins, even within one clock tick", async () => {
  const newsletter = await newsletterFixture(binding);
  vi.useFakeTimers({ toFake: ["Date"] }).setSystemTime(new Date("2026-12-16T00:00:00Z"));
  const created = await repository.create(draft);
  const results = await Promise.all(
    ["Pier one", "Pier two"].map((title) =>
      repository.edit(draft.id, created.updatedAt, { title }),
    ),
  );
  expect(results.filter(Boolean)).toHaveLength(1);
  const winner = results.find(Boolean)!;
  expect(winner.updatedAt).not.toBe(created.updatedAt);
  expect(
    await repository.edit(draft.id, created.updatedAt, {
      status: "published",
      newsletter,
    }),
  ).toBeNull();
  expect(await binding.prepare("SELECT * FROM post_emails").first()).toBeNull();
  expect(await repository.findById(draft.id)).toEqual(winner);
});

test("rolls back a failed email insert, then accepts one retry", async () => {
  const newsletter = await newsletterFixture(binding);
  const created = await repository.create(draft);
  const publish = () =>
    repository.edit(created.id, created.updatedAt, { status: "published", newsletter });
  await binding
    .prepare(`CREATE TRIGGER fail_email BEFORE INSERT ON post_emails
    BEGIN SELECT RAISE(ABORT, 'Email insert failed'); END`)
    .run();
  await expect(publish()).rejects.toThrow(/Email insert failed/);
  expect(await repository.findById(draft.id)).toEqual(created);
  expect(await repository.findPublicBySlug(draft.slug)).toBeNull();
  expect(await binding.prepare("SELECT * FROM post_emails").first()).toBeNull();

  await binding.prepare("DROP TRIGGER fail_email").run();
  const results = await Promise.all([publish(), publish()]);
  expect(results.filter(Boolean)).toHaveLength(1);
  expect(await repository.findById(draft.id)).toMatchObject({ status: "published" });
  expect(
    (await binding.prepare("SELECT post_id, newsletter_id, status FROM post_emails").all()).results,
  ).toEqual([{ post_id: draft.id, newsletter_id: newsletter.id, status: "pending" }]);
  const withdrawn = await repository.edit(created.id, results.find(Boolean)!.updatedAt, {
    status: "draft",
  });
  // Ghost's createOrRetryEmail skips an existing pending email on republication.
  const republished = await repository.edit(created.id, withdrawn!.updatedAt, {
    status: "published",
    newsletter,
  });
  expect(republished?.status).toBe("published");
  expect(
    (await binding.prepare("SELECT post_id, newsletter_id, status FROM post_emails").all()).results,
  ).toEqual([{ post_id: draft.id, newsletter_id: newsletter.id, status: "pending" }]);
});

test("filters before counting and paginates tied dates with a stable ID order", async () => {
  vi.useFakeTimers({ toFake: ["Date"] }).setSystemTime(new Date("2026-12-16T00:00:00Z"));
  for (const id of ["3", "1", "2", "4", "5", "6"]) {
    const post = await repository.create({
      ...draft,
      id,
      slug: `ferry-${id}`,
      authorId: id === "4" ? "guest" : "owner",
      visibility: id === "5" ? "members" : "public",
    });
    if (id !== "6") await repository.edit(id, post.updatedAt, { status: "published" });
  }
  const page = (page: number) => repository.listPublic({ page, limit: 2, authorId: "owner" });
  const first = await page(1);
  expect(first.total).toBe(3);
  expect(new Set(first.posts.map((p) => p.publishedAt)).size).toBe(1);
  expect(first.posts.map((p) => p.id)).toEqual(["3", "2"]);
  expect((await page(2)).posts.map((p) => p.id)).toEqual(["1"]);
  expect(await page(3)).toEqual({ total: 3, posts: [] });
  expect(await page(1)).toEqual(first);
  expect((await repository.listPublic({ page: 1, limit: 5 })).total).toBe(4);
  expect(await repository.findPublicBySlug("ferry-5")).toBeNull();
  for (const reader of ["anonymous", "member"] as const) {
    const detail = await repository.findPublicBySlug("ferry-5", reader);
    const list = await repository.listPublic({ page: 1, limit: 10, reader });
    expect(list.total).toBe(5);
    expect(detail?.html).toBe(reader === "member" ? draft.html : "");
    expect(detail).not.toHaveProperty("lexical");
    expect(list.posts.find((post) => post.id === "5")).toEqual(detail);
    expect(await repository.findPublicBySlug("ferry-6", reader)).toBeNull();
  }
  await expect(page(0)).rejects.toThrow(RangeError);
});

test("featured cards honor publication and reader access across edits", async () => {
  const read = () =>
    repository.listPublic({ page: 1, limit: 4, reader: "anonymous", featured: true });
  const item = await repository.create({ ...draft, featured: true, visibility: "members" });
  await repository.create({ ...draft, id: "ordinary", slug: "ordinary" }, "owner");
  expect((await read()).total).toBe(0);
  const published = await repository.edit(item.id, item.updatedAt, { status: "published" });
  expect(await read()).toMatchObject({
    total: 1,
    posts: [{ id: item.id, html: "", featured: true }],
  });
  expect(await repository.edit(item.id, item.updatedAt, { featured: false })).toBeNull();
  expect((await read()).total).toBe(1);
  await repository.edit(item.id, published!.updatedAt, { featured: false });
  expect((await read()).total).toBe(0);
});

test("related posts exclude the current ID before counting and filling each reader's page", async () => {
  vi.useFakeTimers({ toFake: ["Date"] }).setSystemTime(new Date("2026-12-16T00:00:00Z"));
  const port = { name: "Port" };
  const publish = (id: string, changes: Partial<Draft> = {}) =>
    repository.create({ ...draft, id, slug: id.toLowerCase(), tags: [port], ...changes }, "owner");
  await publish("Z");
  vi.advanceTimersByTime(1000);
  const byline = await publish("B", { authorIds: ["writer", "owner"] });
  await publish("C");
  await publish("D", { tags: [{ name: "News" }, port] });
  const restricted = await publish("E", {
    title: "Member dispatch",
    visibility: "members",
    ...content("Members board at six."),
  });
  const current = await publish("F");
  await publish("G", { tags: [] });

  const options = { page: 1, limit: 4, excludeId: current.id };
  expect(await repository.listPublic({ ...options, reader: "anonymous" })).toMatchObject({
    total: 6,
    posts: [{ id: "G" }, { id: "E" }, { id: "D" }, { id: "C" }],
  });
  const tagged = { ...options, tag: current.primaryTag!.slug };
  for (const reader of ["anonymous", "member"] as const) {
    const result = await repository.listPublic({ ...tagged, reader });
    expect(result).toMatchObject({
      total: 5,
      posts: [
        { id: "E", title: restricted.title, html: reader === "member" ? restricted.html : "" },
        {
          id: "D",
          title: draft.title,
          html: draft.html,
          tags: [{ slug: "news" }, { slug: "port" }],
        },
        { id: "C" },
        { id: "B", authors: byline.authors },
      ],
    });
    expect(result.posts[0]).not.toHaveProperty("lexical");
    expect(result.posts[0]).not.toHaveProperty("uuid");
    expect(await repository.listPublic({ ...tagged, reader, page: 2 })).toMatchObject({
      total: 5,
      posts: [{ id: "Z" }],
    });
  }
});

test("editing a tied post keeps its place across tag and coauthor archive pages", async () => {
  vi.useFakeTimers({ toFake: ["Date"] }).setSystemTime(new Date("2026-12-16T00:00:00Z"));
  const tagged = {
    ...draft,
    authorIds: ["owner", "writer"],
    tags: [{ name: "News" }, { name: "Port" }],
  };
  const last = await repository.create(tagged, "owner");
  for (const id of "ABCDEFGHIJKL") {
    await repository.create({ ...tagged, id, slug: id.toLowerCase() }, "owner");
  }
  await repository.create({ ...draft, id: "Z", slug: "unrelated" }, "owner");
  const archives = [{ tagId: last.tags[1].id }, { authorId: "writer" }];
  const read = (filter: (typeof archives)[number], page: number) =>
    repository.listPublic({ ...filter, page, limit: 12, reader: "anonymous" });
  const firstPage = [..."LKJIHGFEDCBA"];
  for (const filter of archives) {
    expect((await read(filter, 1)).posts.map((post) => post.id)).toEqual(firstPage);
    expect(await read(filter, 2)).toMatchObject({ total: 13, posts: [{ id: last.id }] });
  }

  const before = await publicRevision(binding);
  const edited = (await repository.edit(last.id, last.updatedAt, { title: "New title" }))!;
  expect(edited.publishedAt).toBe(last.publishedAt);
  expect(edited.updatedAt).not.toBe(last.updatedAt);
  const changed = await publicRevision(binding);
  expect(changed).not.toBe(before);
  for (const filter of archives) {
    expect((await read(filter, 1)).posts.map((post) => post.id)).toEqual(firstPage);
    expect(await read(filter, 2)).toMatchObject({
      total: 13,
      posts: [{ id: last.id, title: edited.title, authors: last.authors, tags: last.tags }],
    });
  }

  const withdrawn = (await repository.edit(last.id, edited.updatedAt, { status: "draft" }))!;
  expect(await publicRevision(binding)).not.toBe(changed);
  for (const filter of archives) {
    expect(await read(filter, 2)).toEqual({ total: 12, posts: [] });
  }

  // Auto-publication can store different milliseconds in the same Ghost second.
  vi.advanceTimersByTime(500);
  await repository.edit(last.id, withdrawn.updatedAt, { status: "published", publishedAt: null });
  for (const filter of archives) {
    expect(await read(filter, 2)).toMatchObject({ total: 13, posts: [{ id: last.id }] });
  }
});

test("observes D1 parameter and SQL length boundaries", async () => {
  const query = (n: number) =>
    binding
      .prepare(`SELECT 1 WHERE 1 IN (${Array(n).fill("?").join(",")})`)
      .bind(...Array(n).fill(1))
      .first();
  expect(await query(100)).toEqual({ "1": 1 });
  await expect(query(101)).rejects.toThrow(/too many SQL variables/);
  expect(await binding.prepare("SELECT 1".padEnd(100_000)).first()).toEqual({ "1": 1 });
  await expect(binding.prepare("SELECT 1".padEnd(100_001)).first()).rejects.toThrow(
    /statement too long/,
  );
});

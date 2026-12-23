import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { checkedAdminJson } from "../admin-client-helpers";
import { inviteAuthor, writerEmail } from "../author-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication } from "../member-helpers";
import { singlePostFixture } from "../publication";

type Entry = { id: string; slug: string };
type Post = Entry & { title: string; updated_at: string; visibility: string };
type SearchPost = Post & { excerpt: string | null; url: string };
type Author = Entry & { name: string; profile_image: string | null };
type Tag = Entry & { name: string };
type Resource = "posts" | "authors" | "tags";
type SearchIndex = {
  posts: SearchPost[];
  authors: (Author & { url: string })[];
  tags: (Tag & { url: string })[];
};

function indexedPost(post: Post, excerpt: string | null, origin: string): SearchPost {
  const { id, slug, title, updated_at, visibility } = post;
  return {
    id,
    slug,
    title,
    updated_at: new Date(updated_at).toISOString().replace(/Z$/, "+00:00"),
    visibility,
    excerpt,
    url: origin + "/" + slug + "/",
  };
}

const publicText = "The last ferry sails at dusk.";
const publicBody = Array<string>(20).fill(publicText).join(" ");
const linkedText = "A".repeat(499);
const restrictedText = "A private shipping manifest awaits the crew.";
const previewText = "Weekly crossings resume on Monday.";
const paywallText = "Cabin codes are printed on the inside cover.";
const customExcerpt = "Subscriber dispatch summary.";
const draftTitle = "Unfinished itinerary";
const pageTitle = "Internal guide page";
const tagName = "#Internal ferry log";

function paywalledDocument() {
  const lead = JSON.parse(content(previewText).lexical);
  const tail = JSON.parse(content(paywallText).lexical);
  lead.root.children.push({ type: "paywall", version: 1 }, ...tail.root.children);
  return JSON.stringify(lead);
}

function linkedDocument(urlLength: 509 | 510) {
  const document = JSON.parse(content(linkedText).lexical);
  const [paragraph] = document.root.children;
  const [text] = paragraph.children;
  // A raw 1,024-character HTML prefix ends inside the closing link.
  paragraph.children = [
    {
      type: "link",
      version: 1,
      direction: "ltr",
      format: "",
      indent: 0,
      url: "https://example.test/".padEnd(urlLength, "x"),
      children: [text],
    },
    { ...text, text: " to go" },
  ];
  return JSON.stringify(document);
}

test("Content API search indexes return public fields and refresh after access changes or withdrawal", async () => {
  await withMemberPublication(
    async ({ page, openViewer, origin, read, mailUrl, password }) => {
      const staff = page.request;
      const login = await staff.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(login.status(), "Owner sign-in").toBe(201);
      await singlePostFixture(staff, origin);
      const {
        users: [owner],
      } = await checkedAdminJson<{ users: Author[] }>("Read Owner profile", 200, () =>
        staff.get(admin + "users/me/"),
      );
      const author = await inviteAuthor(page, await openViewer(), mailUrl, origin);
      const key = (await (await read("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key, "Expected a publication key");
      const readIndex = async <T extends Resource>(
        resource: T,
        options: { query?: URLSearchParams; validator?: string } = {},
      ) => {
        const query = new URLSearchParams(options.query);
        query.set("key", key);
        const response = await read(
          "/ghost/api/content/search-index/" + resource + "/?" + query,
          options.validator
            ? { "If-None-Match": options.validator, "Cache-Control": "max-age=0" }
            : undefined,
        );
        expect(response.status, "Read " + resource + " search index").toBe(200);
        const raw = await response.text();
        const rows = JSON.parse(raw) as Pick<SearchIndex, T>;
        expect(Object.keys(rows), "Search indexes return one resource array").toEqual([resource]);
        for (const hidden of [
          fixture.email,
          writerEmail,
          restrictedText,
          customExcerpt,
          paywallText,
          draftTitle,
          pageTitle,
          tagName,
        ]) {
          expect(raw.includes(hidden), resource + " must omit " + hidden).toBe(false);
        }
        return { rows: rows[resource], validator: response.headers.get("etag"), raw };
      };
      const addPost = async (title: string, slug: string, fields: Record<string, unknown> = {}) => {
        const { posts } = await checkedAdminJson<{ posts: Post[] }>("Save " + slug, 201, () =>
          staff.post(admin + "posts/", { data: { posts: [{ title, slug, ...fields }] } }),
        );
        return posts[0];
      };
      const addTag = async (name: string) => {
        const { tags } = await checkedAdminJson<{ tags: Tag[] }>("Create tag", 201, () =>
          staff.post(admin + "tags/", { data: { tags: [{ name }] } }),
        );
        return tags[0];
      };
      const change = async (post: Post, fields: Record<string, unknown>) => {
        const { posts } = await checkedAdminJson<{ posts: Post[] }>("Edit " + post.slug, 200, () =>
          staff.put(admin + "posts/" + post.id + "/", {
            data: { posts: [{ ...fields, updated_at: post.updated_at }] },
          }),
        );
        return posts[0];
      };
      const tag = await addTag("Ferry traffic");
      const unused = await addTag("Unused timetable");
      await addTag(tagName);
      await addPost(draftTitle, "unfinished-itinerary", { authors: [{ id: author.id }] });
      const startingAuthors = await readIndex("authors");
      expect(startingAuthors.rows.some(({ id }) => id === author.id)).toBe(false);
      assert(startingAuthors.validator, "The initial author index has a validator");
      const {
        pages: [publishedPage],
      } = await checkedAdminJson<{ pages: Entry[] }>("Publish a page", 201, () =>
        staff.post(admin + "pages/", {
          data: {
            pages: [{ title: pageTitle, status: "published", authors: [{ id: author.id }] }],
          },
        }),
      );
      expect(
        (await readIndex("authors", { validator: startingAuthors.validator })).rows,
      ).toContainEqual({
        id: author.id,
        slug: author.slug,
        name: author.name,
        profile_image: author.profile_image,
        url: origin + "/author/" + author.slug + "/",
      });

      const restricted = await addPost("Crew dispatch", "crew-dispatch", {
        status: "published",
        visibility: "members",
        lexical: content(restrictedText).lexical,
        custom_excerpt: customExcerpt,
        published_at: "2021-06-18T09:00:00.000Z",
      });
      const paywalled = await addPost("Crossing notice", "crossing-notice", {
        status: "published",
        visibility: "paid",
        lexical: paywalledDocument(),
        published_at: "2022-06-18T09:00:00.000Z",
      });
      const custom = await addPost("Opening hours", "opening-hours", {
        status: "published",
        lexical: content("The public timetable is posted above the hatch.").lexical,
        custom_excerpt: "Updates for the summer timetable.",
        published_at: "2023-06-18T09:00:00.000Z",
      });
      const linked: Post[] = [];
      for (const urlLength of [509, 510] as const) {
        linked.push(
          await addPost("Departure link " + urlLength, "departure-link-" + urlLength, {
            status: "published",
            lexical: linkedDocument(urlLength),
            published_at: "2024-06-18T09:00:00.000Z",
          }),
        );
      }
      const lastUpdate = Math.max(
        ...[restricted, paywalled, custom, ...linked].map(({ updated_at }) =>
          Date.parse(updated_at),
        ),
      );
      // Ghost stores whole seconds. Give the next edit its own timestamp.
      await expect
        .poll(() => Math.floor(Date.now() / 1000), { interval: 50, timeout: 4000 })
        .toBeGreaterThan(Math.floor(lastUpdate / 1000));
      const live = await addPost("Evening schedule", "evening-schedule", {
        status: "published",
        lexical: content(publicBody).lexical,
        published_at: "2020-06-18T09:00:00.000Z",
        authors: [{ id: author.id }],
        tags: [{ id: tag.id }, tagName],
      });
      const postIndex = await readIndex("posts");
      const expectedRows = [
        [live, publicBody.slice(0, 500)],
        [restricted, ""],
        [paywalled, ""],
        [custom, "Updates for the summer timetable."],
        ...linked.map((post) => [post, linkedText + " "] as const),
      ] as const;
      expect(postIndex.rows.map(({ id }) => id).at(0), "Newest revision appears first").toBe(
        live.id,
      );
      for (const [entry, excerpt] of expectedRows) {
        const row = postIndex.rows.find(({ id }) => id === entry.id);
        assert(row, "Search post exists");
        expect(row).toEqual(indexedPost(entry, excerpt, origin));
      }
      expect(postIndex.rows).toHaveLength(expectedRows.length);
      expect(postIndex.rows.map((row) => Date.parse(row.updated_at))).toEqual(
        postIndex.rows.map((row) => Date.parse(row.updated_at)).sort((a, b) => b - a),
      );

      const authorIndex = await readIndex("authors");
      expect(authorIndex.rows).toEqual(
        expect.arrayContaining(
          [author, owner].map(({ id, slug, name, profile_image }) => ({
            id,
            slug,
            name,
            profile_image,
            url: origin + "/author/" + slug + "/",
          })),
        ),
      );
      expect(authorIndex.rows).toHaveLength(2);
      const tagIndex = await readIndex("tags");
      for (const { id, slug, name } of [tag, unused]) {
        expect(tagIndex.rows).toContainEqual({
          id,
          slug,
          name,
          url: origin + "/tag/" + slug + "/",
        });
      }
      for (const row of tagIndex.rows) {
        expect(Object.keys(row).sort()).toEqual(["id", "name", "slug", "url"]);
      }

      const query = new URLSearchParams({
        limit: "1",
        page: "999",
        fields: "slug",
        order: "title asc",
        filter: "slug:not-found",
      });
      expect((await readIndex("posts", { query })).rows).toEqual(postIndex.rows);
      expect((await readIndex("authors", { query })).rows).toEqual(authorIndex.rows);
      expect((await readIndex("tags", { query })).rows).toEqual(tagIndex.rows);

      assert(postIndex.validator && authorIndex.validator, "Search indexes have validators");
      const ownerName = "Zoe Ferry";
      await checkedAdminJson("Rename the Owner", 200, () =>
        staff.put(admin + "users/" + owner.id + "/", {
          data: { users: [{ name: ownerName }] },
        }),
      );
      const renamedAuthors = await readIndex("authors", { validator: authorIndex.validator });
      assert(renamedAuthors.validator, "The updated author index has a validator");
      expect(renamedAuthors.validator).not.toBe(authorIndex.validator);
      expect(renamedAuthors.rows.map(({ id, name }) => ({ id, name }))).toEqual([
        { id: owner.id, name: ownerName },
        { id: author.id, name: author.name },
      ]);

      const membersOnly = await change(live, { visibility: "members" });
      const restrictedIndex = await readIndex("posts", { validator: postIndex.validator });
      expect(restrictedIndex.validator).not.toBe(postIndex.validator);
      const restrictedRow = restrictedIndex.rows.find(({ id }) => id === live.id);
      assert(restrictedRow, "A published members post keeps its index entry");
      const body =
        import.meta.env.MODE === "changed"
          ? JSON.stringify({
              posts: restrictedIndex.rows.map((row) =>
                row.id === live.id ? { ...row, excerpt: publicText } : row,
              ),
            })
          : restrictedIndex.raw;
      expect(body.includes(publicText), "Protect the previously public body").toBe(false);
      expect(restrictedRow).toEqual(indexedPost(membersOnly, "", origin));

      expect((await staff.delete(admin + "pages/" + publishedPage.id + "/")).status()).toBe(204);
      await change(membersOnly, { status: "draft" });
      const withdrawn = await readIndex("posts", { validator: postIndex.validator });
      expect(withdrawn.validator).not.toBe(postIndex.validator);
      expect(withdrawn.rows.some(({ id }) => id === live.id)).toBe(false);
      expect(withdrawn.raw.includes(live.title), "Withdrawn title is absent").toBe(false);
      expect(withdrawn.raw.includes(publicText), "Withdrawn body is absent").toBe(false);
      const authorsAfterWithdrawal = await readIndex("authors", {
        validator: renamedAuthors.validator,
      });
      expect(authorsAfterWithdrawal.validator).not.toBe(renamedAuthors.validator);
      expect(authorsAfterWithdrawal.rows.map(({ id }) => id)).toEqual([owner.id]);
    },
    { port: 2640, secondReader: true },
  );
});

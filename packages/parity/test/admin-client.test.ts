import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import {
  adminClientCall,
  adminIntegration,
  checkedAdminJson,
  type AdminPost,
  type AdminPosts,
} from "../admin-client-helpers";
import { admin, withMemberPublication, worker } from "../member-helpers";

type Status = "draft" | "published";
const slug = "quay-timetable";
const permalink = `/${slug}/`;
const contentPosts = "/ghost/api/content/posts/";
const options = { formats: "lexical,html" };

const editions = [
  { title: "Quay timetable notes", text: "Draft crossings await confirmation." },
  { title: "Quay timetable morning edition", text: "The morning crossing leaves at eight." },
  { title: "Quay timetable evening edition", text: "The evening crossing leaves at six." },
] as const;
type Edition = (typeof editions)[number];

function postFields(post: AdminPost) {
  // Keep post fields used by the integration separate from server-local data.
  return {
    id: post.id,
    uuid: post.uuid,
    title: post.title,
    slug: post.slug,
    status: post.status,
    visibility: post.visibility,
    lexical: post.lexical,
    html: post.html,
    url: post.url,
    created_at: post.created_at,
    updated_at: post.updated_at,
    published_at: post.published_at,
    email: post.email,
    authors: post.authors?.map(({ id }) => id),
  };
}

async function checkPost(
  staff: Page,
  posts: AdminPosts,
  post: AdminPost,
  expected: { edition: Edition; status: Status; author: string; publishedAt: string | null },
  previous?: AdminPost,
) {
  const { id, uuid } = post;
  const { edition, status, author, publishedAt } = expected;
  const origin = new URL(staff.url()).origin;
  const result = postFields(post);
  const format = content(edition.text);
  const label = `${status} response for ${edition.title}`;
  expect(result.html, `${label} renders the saved Lexical content`).toBe(format.html);
  expect(result, label).toMatchObject({
    id: expect.stringMatching(/^[a-f0-9]{24}$/),
    uuid: expect.stringMatching(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/),
    title: edition.title,
    slug,
    status,
    visibility: "public",
    lexical: format.lexical,
    url: origin + (status === "published" ? permalink : `/p/${uuid}/`),
    published_at: publishedAt,
    email: null,
    authors: [author],
  });
  expect(Number.isFinite(Date.parse(result.created_at)), "Creation time").toBe(true);
  expect(Date.parse(result.updated_at), "Revision time").toBeGreaterThanOrEqual(
    Date.parse(previous?.updated_at ?? result.created_at),
  );
  if (previous) {
    expect({ id, uuid, created_at: result.created_at }, "Stable post identity").toEqual({
      id: previous.id,
      uuid: previous.uuid,
      created_at: previous.created_at,
    });
  }
  const saved = await adminClientCall("Read post by ID", () => posts.read({ id }, options));
  expect(postFields(saved), "Fresh Admin client read").toEqual(result);

  const { posts: ownerPosts } = await checkedAdminJson<{ posts: AdminPost[] }>(
    "Owner reads integration write",
    200,
    () => staff.request.get(`${admin}posts/${id}/?formats=${options.formats}`),
  );
  expect(ownerPosts).toHaveLength(1);
  expect(postFields(ownerPosts[0]), "Independent Owner read").toEqual(result);

  const editor = `#/editor/post/${id}/`;
  if (new URL(staff.url()).hash === editor) await staff.reload();
  else await staff.goto("/ghost/" + editor);
  await staff
    .getByTestId("editor-status")
    .filter({
      hasText: status === "draft" ? "Draft" : "Published",
    })
    .waitFor();
  await staff.getByTestId("editor-body").getByText(edition.text, { exact: true }).waitFor();
  expect(await staff.getByTestId("editor-title-input").inputValue(), "Saved editor title").toBe(
    edition.title,
  );
}

async function publicViews(
  origin: string,
  contentKey: string,
  phase: string,
  id: string,
  edition?: Edition,
  warm = false,
) {
  for (const [surface, path, keyed, detail] of [
    ["Homepage", "/", false, false],
    ["Permalink", permalink, false, true],
    ["Content API browse", contentPosts, true, false],
    ["Content API slug", contentPosts + "slug" + permalink, true, true],
  ] as const) {
    const url = new URL(path, origin);
    if (keyed) url.searchParams.set("key", contentKey);
    let response: Response;
    try {
      response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
    } catch {
      throw new Error(`${surface} request failed`);
    }
    const label = `${surface} after ${phase}`;
    const expected = detail && !edition ? 404 : 200;
    expect(response.status, `${label} status`).toBe(expected);
    expect(response.headers.get("content-type"), `${label} media type`).toMatch(
      keyed ? /^application\/json\b/ : /^text\/html\b/,
    );
    if (worker && warm) {
      expect(response.headers.get("x-ghostflare-cache"), `${label} cache`).toBe("HIT");
    }
    const body = await response.text();
    for (const version of editions) {
      expect(body.includes(version.title), `${label} exposes ${version.title}`).toBe(
        edition === version,
      );
      if (keyed || detail || edition !== version) {
        expect(body.includes(version.text), `${label} exposes revision text`).toBe(
          edition === version,
        );
      }
    }
    if (keyed) {
      let result;
      try {
        result = JSON.parse(body);
      } catch {
        throw new Error(`${label} returned invalid JSON`);
      }
      if (expected === 404) {
        expect(result.errors?.[0]?.type, label).toBe("NotFoundError");
      } else {
        const found = result.posts.filter(
          (post: AdminPost) => post.id === id || post.slug === slug,
        );
        expect(found, label).toHaveLength(edition ? 1 : 0);
        if (edition) {
          expect(found[0], label).toMatchObject({
            id,
            slug,
            title: edition.title,
            url: origin + permalink,
            html: content(edition.text).html,
          });
          expect(found[0], label).not.toHaveProperty("lexical");
        }
      }
    } else if (detail && edition) {
      expect(body.includes(content(edition.text).html), `${label} renders the paragraph`).toBe(
        true,
      );
    }
  }
}

async function checkPermalink(reader: Page, edition?: Edition) {
  const opened = await reader.goto(permalink);
  expect(opened?.status(), "Reader opens permalink").toBe(edition ? 200 : 404);
  if (edition) {
    const article = reader.getByRole("article");
    await article.getByRole("heading", { level: 1, name: edition.title, exact: true }).waitFor();
    await article.locator(".gh-content > p").getByText(edition.text, { exact: true }).waitFor();
  } else {
    expect(await reader.getByRole("article").count(), "Withdrawn article in the DOM").toBe(0);
  }
}

test("The unchanged Admin client edits, publishes and withdraws a Lexical post", async () => {
  await withMemberPublication(
    async ({ page: staff, owner, password, openViewer, origin }) => {
      const { posts, contentKey } = await adminIntegration(
        staff,
        origin,
        password,
        "Quay timetable integration",
      );
      await staff.goto("/ghost/");
      const reader = await openViewer();

      const [initial, morning, evening] = editions;
      const author = owner.id;
      const draft = await adminClientCall("Create draft", () =>
        posts.add(
          {
            title: initial.title,
            slug,
            lexical: content(initial.text).lexical,
          },
          options,
        ),
      );
      const { id } = draft;
      await checkPost(staff, posts, draft, {
        edition: initial,
        status: "draft",
        author,
        publishedAt: null,
      });

      const revised = await adminClientCall("Edit draft", () =>
        posts.edit(
          {
            id,
            updated_at: draft.updated_at,
            title: morning.title,
            lexical: content(morning.text).lexical,
          },
          options,
        ),
      );
      await checkPost(
        staff,
        posts,
        revised,
        { edition: morning, status: "draft", author, publishedAt: null },
        draft,
      );
      await publicViews(origin, contentKey, "draft edit", id);
      await checkPermalink(reader);

      const published = await adminClientCall("Publish draft", () =>
        posts.edit({ id, updated_at: revised.updated_at, status: "published" }, options),
      );
      const publishedAt = published.published_at;
      assert(publishedAt && Number.isFinite(Date.parse(publishedAt)), "Published at timestamp");
      await checkPost(
        staff,
        posts,
        published,
        { edition: morning, status: "published", author, publishedAt },
        revised,
      );
      await publicViews(origin, contentKey, "publication", id, morning);
      await publicViews(origin, contentKey, "repeated publication reads", id, morning, true);
      await checkPermalink(reader, morning);

      const updated = await adminClientCall("Edit live post", () =>
        posts.edit(
          {
            id,
            updated_at: published.updated_at,
            title: evening.title,
            lexical: content(evening.text).lexical,
          },
          options,
        ),
      );
      // A changed run must reject a stale response even when the persisted write succeeds.
      const observed =
        import.meta.env.MODE === "changed" ? { ...updated, html: published.html } : updated;
      await checkPost(
        staff,
        posts,
        observed,
        { edition: evening, status: "published", author, publishedAt },
        published,
      );
      await publicViews(origin, contentKey, "live edit", id, evening);
      await publicViews(origin, contentKey, "repeated live edit reads", id, evening, true);
      await checkPermalink(reader, evening);

      const withdrawn = await adminClientCall("Withdraw live post", () =>
        posts.edit({ id, updated_at: updated.updated_at, status: "draft" }, options),
      );
      await checkPost(
        staff,
        posts,
        withdrawn,
        { edition: evening, status: "draft", author, publishedAt },
        updated,
      );
      await publicViews(origin, contentKey, "withdrawal", id);
      await publicViews(origin, contentKey, "repeated withdrawal reads", id);
      await checkPermalink(reader);
    },
    { port: 2534 },
  );
});

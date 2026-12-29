// Ghost packages/testing/test-data/src/builders/comment.ts and comment-thread.ts.
// Inject the clock, generated IDs, complete synthetic member and Faker text.
type CommentValues<Member> = {
  now: Date;
  member: Member;
  postTitle: string;
  suffix: string;
  postId: string;
  id: string;
  sentence: string;
};

type Post = {
  id: string;
  title: string;
  slug: string;
  url: string;
  feature_image?: string;
  excerpt?: string;
};

function counts(replies = 0, direct_replies = 0) {
  return { replies, direct_replies, likes: 0, dislikes: 0, reports: 0 };
}

function defaults<Member extends { id: string }>(values: CommentValues<Member>) {
  const { now, member, postTitle, suffix, postId, id, sentence } = values;
  const timestamp = now.toISOString();
  const slug = postTitle
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s-]+/g, "-")
    .replace(/^-|-$/g, "");
  const postSlug = `${slug}-${suffix.toLowerCase()}`;
  const post: Post = {
    id: postId,
    title: postTitle,
    slug: postSlug,
    url: `https://example.com/${postSlug}/`,
  };

  return {
    id,
    html: `<p>${sentence}</p>`,
    status: "published" as "published" | "hidden" | "deleted",
    pinned: false,
    created_at: timestamp,
    updated_at: timestamp,
    post_id: post.id,
    member_id: member.id,
    parent_id: null as string | null,
    in_reply_to_id: null as string | null,
    in_reply_to_snippet: null as string | null,
    member,
    post,
    count: counts(),
  };
}

export function commentBuilder<Member extends { id: string }>(
  generate: () => CommentValues<Member>,
) {
  type Row = ReturnType<typeof defaults<Member>>;
  type Overrides = Partial<Row>;
  type Spec = { overrides: Overrides; replies: Spec[] };
  type Replies = (Spec | string)[] | number;

  function comment(overrides: Overrides = {}) {
    return { ...defaults(generate()), ...overrides };
  }

  function toOverrides(input: Overrides | string): Overrides {
    return typeof input === "string" ? { html: `<p>${input}</p>` } : input;
  }

  function specs(input: Replies): Spec[] {
    if (typeof input === "number") {
      return Array.from({ length: input }, (_, index) => reply(`Reply ${index + 1}`));
    }
    return input.map((item) => (typeof item === "string" ? reply(item) : item));
  }

  function reply(input: Overrides | string = {}, replies: Replies = []): Spec {
    return { overrides: toOverrides(input), replies: specs(replies) };
  }

  function descendants(children: Spec[]): number {
    return children.reduce((total, child) => total + 1 + descendants(child.replies), 0);
  }

  function commentThread(input: Overrides | string = {}, replies: Replies = []) {
    const children = specs(replies);
    const root = comment({
      count: counts(descendants(children), children.length),
      ...toOverrides(input),
    });
    const all = [root];

    function append(target: Row, children: Spec[]) {
      for (const child of children) {
        const built = comment({
          count: counts(descendants(child.replies), child.replies.length),
          post_id: root.post_id,
          post: root.post,
          parent_id: root.id,
          in_reply_to_id: target.id,
          in_reply_to_snippet: target.html
            .replace(/<[^>]*>/g, "")
            .replace(/\s+/g, " ")
            .trim(),
          ...child.overrides,
        });
        all.push(built);
        append(built, child.replies);
      }
    }

    append(root, children);
    return Object.assign(all, { root, all });
  }

  return { comment, reply, commentThread };
}

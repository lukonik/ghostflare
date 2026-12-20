import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { ChevronRight, FileText } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { adminRequest, getAdmin } from "../api";
import { staffAccess, type StaffUser } from "../staff-access";
import { PublishedDialog, publicationKey } from "./publish";

export type PostVisibility = "public" | "members";

export interface Post {
  id: string;
  uuid: string;
  title: string;
  lexical: string | null;
  updated_at: string;
  status: "draft" | "published";
  visibility: PostVisibility;
  url: string;
  authors?: { id: string; name: string }[];
  primary_author?: { id: string; name: string };
}

interface PostList {
  posts: Post[];
  meta?: { pagination: { next: number | null } };
}

export interface Canvas {
  title: string;
  lexical: string | null;
  visibility: PostVisibility;
}

export const postListKey = ["admin", "posts"];
export const postKey = (id: string | undefined) => ["admin", "post", id];
const postsEndpoint = "posts/";
const postEndpoint = (id: string) => postsEndpoint + encodeURIComponent(id) + "/";
export const postEditorUrl = (id?: string) =>
  "#/editor/post/" + (id ? encodeURIComponent(id) + "/" : "");

export async function loadPost(id: string) {
  const { posts } = await getAdmin<{ posts: Post[] }>(
    postEndpoint(id) + "?formats=lexical&include=authors",
  );
  const post = posts[0];
  if (!post) throw new Error("Post not found.");
  return post;
}

export async function writePost(
  canvas: Partial<Canvas>,
  previous?: Post,
  status = previous?.status ?? "draft",
  authorId?: string,
): Promise<Post> {
  const endpoint = previous ? postEndpoint(previous.id) : postsEndpoint;
  const body = {
    posts: [
      {
        title: canvas.title === undefined ? undefined : canvas.title || "(Untitled)",
        lexical: canvas.lexical,
        visibility: canvas.visibility,
        status,
        updated_at: previous?.updated_at,
        authors: !previous && authorId ? [{ id: authorId }] : undefined,
      },
    ],
  };
  const data: { posts: Post[] } = JSON.parse(
    await adminRequest(
      endpoint + "?formats=lexical&include=authors",
      previous ? "PUT" : "POST",
      body,
    ),
  );
  const post = data.posts[0];
  if (!post || post.status !== status) throw new Error("The post could not be saved.");
  return post;
}

export function canEditPost(staff: StaffUser, post?: Post) {
  if (!post) return true;
  const access = staffAccess(staff);
  if (!access.ownPostsOnly) return true;
  const authored =
    post.authors?.some((author) => author.id === staff.id) ?? post.primary_author?.id === staff.id;
  return authored && (!access.contributor || post.status === "draft");
}

export function Posts({ staff }: { staff: StaffUser }) {
  const queryClient = useQueryClient();
  const heading = useRef<HTMLHeadingElement>(null);
  const [publication, setPublication] = useState(() =>
    queryClient.getQueryData<Pick<Post, "title" | "url">>(publicationKey),
  );
  const [page, setPage] = useState(1);
  const access = staffAccess(staff);
  const filters = new URLSearchParams({ limit: "30", page: String(page), include: "authors" });
  if (access.ownPostsOnly) filters.set("filter", "authors.id:" + staff.id);
  const { data, isPending, error, refetch } = useQuery({
    queryKey: [...postListKey, staff.id, filters.toString()],
    queryFn: () => getAdmin<PostList>(postsEndpoint + "?" + filters),
  });
  const next = data?.meta?.pagination.next;

  useEffect(() => {
    queryClient.removeQueries({ queryKey: publicationKey, exact: true });
  }, [queryClient]);

  return (
    <main className="min-w-0 flex-1 px-6 py-8 sm:px-10">
      <header className="flex items-center justify-between gap-4 pb-5">
        <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold tracking-tight">
          Posts
        </h1>
        <a
          href={postEditorUrl()}
          className="rounded-lg bg-[#15171a] px-4 py-2 text-sm font-semibold text-white hover:bg-black"
        >
          New post
        </a>
      </header>
      <div data-testid="post-list" className="border-t border-black/10">
        {isPending && (
          <p role="status" className="py-6 text-sm text-gray-500">
            Loading posts…
          </p>
        )}
        {error && (
          <p role="alert" className="py-6 text-sm text-red-700">
            {error.message}{" "}
            <Button type="button" className="underline" onClick={() => void refetch()}>
              Retry
            </Button>
          </p>
        )}
        {data?.posts.length === 0 && <p className="py-6 text-sm text-gray-500">No posts yet.</p>}
        <ul className="divide-y divide-black/10">
          {data?.posts.map((post) => (
            <li key={post.id}>
              <a
                href={
                  access.contributor && post.status === "published"
                    ? post.url
                    : postEditorUrl(post.id)
                }
                data-testid="post-list-item-link"
                className="flex items-center gap-4 rounded-lg py-4 hover:bg-gray-50 focus-visible:outline-2"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-md bg-gray-100 text-gray-500">
                  <FileText size={17} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{post.title}</span>
                  <span className="text-sm text-gray-500">
                    {post.status === "published" ? "Published" : "Draft"}
                  </span>
                </span>
                <ChevronRight className="shrink-0 text-gray-400" size={17} aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      </div>
      {(page > 1 || next) && (
        <nav aria-label="Posts pages" className="mt-5 flex gap-3 text-sm">
          <Button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <Button type="button" disabled={!next} onClick={() => next && setPage(next)}>
            Next
          </Button>
        </nav>
      )}
      <PublishedDialog
        post={publication}
        onClose={() => setPublication(undefined)}
        finalFocus={() => heading.current}
      />
    </main>
  );
}

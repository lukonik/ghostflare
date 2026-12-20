import { useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { ChevronRight, FileText } from "lucide-react";
import { useState } from "react";
import { adminRequest, getAdmin } from "../api";

export interface Draft {
  id: string;
  uuid: string;
  title: string;
  lexical: string | null;
  updated_at: string;
  status: string;
}

interface DraftList {
  posts: Draft[];
  meta?: { pagination: { next: number | null } };
}

export interface Canvas {
  title: string;
  lexical: string | null;
}

export const draftListKey = ["admin", "drafts"];
export const draftKey = (id: string | undefined) => ["admin", "post", id];
const postsEndpoint = "posts/";
const postEndpoint = (id: string) => postsEndpoint + encodeURIComponent(id) + "/";
export const postEditorUrl = (id?: string) =>
  "#/editor/post/" + (id ? encodeURIComponent(id) + "/" : "");

export async function loadDraft(id: string) {
  const { posts } = await getAdmin<{ posts: Draft[] }>(postEndpoint(id) + "?formats=lexical");
  if (posts[0]?.status !== "draft") throw new Error("This post is no longer a draft.");
  return posts[0];
}

export async function writeDraft(canvas: Canvas, previous?: Draft): Promise<Draft> {
  const endpoint = previous ? postEndpoint(previous.id) : postsEndpoint;
  const body = {
    posts: [
      {
        title: canvas.title || "(Untitled)",
        lexical: canvas.lexical,
        status: "draft",
        updated_at: previous?.updated_at,
      },
    ],
  };
  const data: { posts: Draft[] } = JSON.parse(
    await adminRequest(endpoint + "?formats=lexical", previous ? "PUT" : "POST", body),
  );
  return data.posts[0];
}

export function Posts() {
  const [page, setPage] = useState(1);
  const { data, isPending, error, refetch } = useQuery({
    queryKey: [...draftListKey, page],
    queryFn: () =>
      getAdmin<DraftList>(
        postsEndpoint +
          "?" +
          new URLSearchParams({ filter: "status:draft", limit: "30", page: String(page) }),
      ),
  });
  const next = data?.meta?.pagination.next;

  return (
    <main className="min-w-0 flex-1 px-6 py-8 sm:px-10">
      <header className="flex items-center justify-between gap-4 pb-5">
        <h1 className="text-3xl font-bold tracking-tight">Posts</h1>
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
                href={postEditorUrl(post.id)}
                data-testid="post-list-item-link"
                className="flex items-center gap-4 rounded-lg py-4 hover:bg-gray-50 focus-visible:outline-2"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-md bg-gray-100 text-gray-500">
                  <FileText size={17} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{post.title}</span>
                  <span className="text-sm text-gray-500">Draft</span>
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
    </main>
  );
}

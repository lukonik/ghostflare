import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogViewport,
} from "@ui-sdk/react/dialog";
import { Eye, EyeOff } from "lucide-react";
import { useRef, useState } from "react";
import { adminRequest, getAdmin } from "./api";

interface CommentMember {
  id: string;
  name: string | null;
  email: string;
  can_comment?: boolean;
}

interface Comment {
  id: string;
  html: string | null;
  status: "published" | "hidden" | "deleted";
  pinned: boolean;
  parent_id: string | null;
  created_at: string;
  member?: CommentMember | null;
  post?: { title: string; url: string } | null;
  count?: { replies?: number; likes?: number; reports?: number };
}

interface CommentsResponse {
  comments: Comment[];
  meta: { pagination: { next: number | null } };
}

const filters = [
  { value: "", label: "All comments" },
  { value: "status:published", label: "Published" },
  { value: "status:hidden", label: "Hidden" },
  { value: "count.reports:>0", label: "Reported" },
];

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function commentText(html: string | null) {
  const template = document.createElement("template");
  template.innerHTML = (html ?? "").replace(/<(?:br\b[^>]*|\/(?:p|li|blockquote))>/gi, "\n");
  return template.content.textContent?.trim();
}

function postLink({ id, post }: Comment) {
  if (!post?.url || !URL.canParse(post.url, location.origin)) return;
  const url = new URL(post.url, location.origin);
  if (url.protocol !== "https:" && url.protocol !== "http:") return;
  url.hash = `ghost-comments-${id}`;
  return url.href;
}

export function Comments({ staffId, path }: { staffId: string; path: string }) {
  const params = new URLSearchParams(path.split("?")[1]);
  const filter = filters.find(({ value }) => value === params.get("filter"))?.value ?? "";
  const listKey = ["admin", "comments", staffId];
  const client = useQueryClient();
  const [disable, setDisable] = useState<{ member: CommentMember; commentId: string }>();
  const [hidePrevious, setHidePrevious] = useState(false);
  const menuTrigger = useRef<HTMLElement | null>(null);
  const list = useInfiniteQuery({
    queryKey: [...listKey, filter],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      const search = new URLSearchParams({
        page: String(pageParam),
        limit: "30",
        include: "member,post,count.likes,count.replies,count.reports",
        order: "created_at desc",
      });
      if (filter) search.set("filter", filter);
      return getAdmin<CommentsResponse>(`comments/?${search}`);
    },
    getNextPageParam: ({ meta }) => meta.pagination.next,
  });
  const update = useMutation({
    mutationFn: ({
      id,
      ...fields
    }: {
      id: string;
      status?: "hidden" | "published";
      pinned?: boolean;
    }) =>
      adminRequest(`comments/${encodeURIComponent(id)}/`, "PUT", { comments: [{ id, ...fields }] }),
    onSuccess: () => client.invalidateQueries({ queryKey: listKey }),
  });
  const memberAction = useMutation({
    mutationFn: ({
      id,
      disabled,
      commentId,
    }: {
      id: string;
      disabled: boolean;
      commentId: string;
    }) =>
      adminRequest(
        `members/${encodeURIComponent(id)}/commenting/${disabled ? "disable" : "enable"}`,
        "POST",
        disabled
          ? { reason: `Disabled from comment ${commentId}`, hide_comments: hidePrevious }
          : {},
      ),
    onSuccess: async (_, { id }) => {
      setDisable(undefined);
      await Promise.all([
        client.invalidateQueries({ queryKey: listKey }),
        client.invalidateQueries({ queryKey: ["members"] }),
        client.invalidateQueries({ queryKey: ["member", id] }),
      ]);
    },
  });
  const working = update.isPending || memberAction.isPending;
  const comments = list.data?.pages.flatMap(({ comments }) => comments);

  function changeFilter(value: string) {
    update.reset();
    memberAction.reset();
    const search = new URLSearchParams(value ? { filter: value } : {});
    location.hash = value ? `#/comments?${search}` : "#/comments/";
  }

  return (
    <main className="min-w-0 flex-1 px-6 py-8 sm:px-10 lg:pt-14">
      <div className="mx-auto max-w-5xl">
        <header className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-bold tracking-tight">Comments</h1>
          <label className="flex items-center gap-3 text-sm">
            Status
            <select
              className="publication-input"
              disabled={working}
              value={filter}
              onChange={(event) => changeFilter(event.currentTarget.value)}
            >
              {filters.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </header>
        {list.isPending && <p role="status">Loading comments…</p>}
        {list.error && (
          <p role="alert" className="mb-4 text-sm text-red-700">
            {list.error.message}{" "}
            <Button className="underline" onClick={() => void list.refetch()}>
              Retry
            </Button>
          </p>
        )}
        {update.error && (
          <p role="alert" className="mb-4 text-sm text-red-700">
            {update.error.message}
          </p>
        )}
        {!disable && memberAction.error && (
          <p role="alert" className="mb-4 text-sm text-red-700">
            {memberAction.error.message}
          </p>
        )}
        {comments && (
          <div
            data-testid="comments-list"
            className="divide-y divide-black/10 border-y border-black/10"
          >
            {comments.length === 0 && (
              <p className="px-4 py-10 text-center text-sm text-gray-600">No comments found.</p>
            )}
            {comments.map((comment) => {
              const { id, status, created_at, pinned, member, post, count, parent_id } = comment;
              const hidden = status === "hidden";
              const url = postLink(comment);
              const name = member?.name || "Member";
              return (
                <article key={id} data-testid="comment-list-row" className="flex gap-3 py-5">
                  <span
                    className="grid size-8 shrink-0 place-items-center rounded-full bg-gray-100 text-xs font-semibold text-gray-700"
                    aria-hidden
                  >
                    {name.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <header className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
                      <strong>{name}</strong>
                      {post && <span className="text-gray-600">on {post.title}</span>}
                      <time className="text-xs text-gray-600" dateTime={created_at}>
                        {timeFormat.format(new Date(created_at))}
                      </time>
                      {hidden && <span className="rounded bg-gray-100 px-2 text-xs">Hidden</span>}
                      {pinned && <span className="rounded bg-gray-100 px-2 text-xs">Pinned</span>}
                      {member?.can_comment === false && (
                        <span className="rounded bg-gray-100 px-2 text-xs">
                          Commenting disabled
                        </span>
                      )}
                    </header>
                    <p
                      className="my-2 text-sm wrap-break-word whitespace-pre-wrap"
                      data-testid="comment-content"
                    >
                      {status === "deleted"
                        ? "This comment has been deleted."
                        : commentText(comment.html)}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 text-sm text-gray-600">
                      {status !== "deleted" && (
                        <Button
                          className="staff-button-outline flex items-center gap-1.5"
                          disabled={working}
                          onClick={() =>
                            update.mutate({ id, status: hidden ? "published" : "hidden" })
                          }
                        >
                          {hidden ? (
                            <Eye size={16} aria-hidden />
                          ) : (
                            <EyeOff size={16} aria-hidden />
                          )}
                          {hidden ? "Show" : "Hide"}
                        </Button>
                      )}
                      <span>{count?.replies ?? 0} replies</span>
                      <span>{count?.likes ?? 0} likes</span>
                      <span>{count?.reports ?? 0} reports</span>
                      <details className="relative">
                        <summary className="publication-action cursor-pointer">
                          Comment actions
                        </summary>
                        <div className="absolute z-10 mt-1 grid min-w-max gap-1 rounded-md border border-gray-200 bg-white p-2 shadow-lg">
                          {url && (
                            <a
                              className="publication-action"
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              View on post
                            </a>
                          )}
                          {member && (
                            <a
                              className="publication-action"
                              href={`#/members/${encodeURIComponent(member.id)}`}
                            >
                              View member
                            </a>
                          )}
                          {!parent_id && status !== "deleted" && (
                            <Button
                              className="publication-action"
                              disabled={working}
                              onClick={(event) => {
                                event.currentTarget.closest("details")?.removeAttribute("open");
                                update.mutate({ id, pinned: !pinned });
                              }}
                            >
                              {pinned ? "Unpin comment" : "Pin comment"}
                            </Button>
                          )}
                          {member && (
                            <Button
                              className="publication-action"
                              disabled={working}
                              onClick={(event) => {
                                const details = event.currentTarget.closest("details");
                                menuTrigger.current = details?.querySelector("summary") ?? null;
                                details?.removeAttribute("open");
                                memberAction.reset();
                                if (member.can_comment === false) {
                                  menuTrigger.current?.focus();
                                  memberAction.mutate({
                                    id: member.id,
                                    disabled: false,
                                    commentId: id,
                                  });
                                } else {
                                  setHidePrevious(false);
                                  setDisable({ member, commentId: id });
                                }
                              }}
                            >
                              {member.can_comment === false
                                ? "Enable commenting"
                                : "Disable commenting"}
                            </Button>
                          )}
                        </div>
                      </details>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {list.hasNextPage && (
          <Button
            className="staff-button-outline mt-5"
            disabled={list.isFetching}
            onClick={() => void list.fetchNextPage()}
          >
            {list.isFetchingNextPage ? "Loading…" : "Show more comments"}
          </Button>
        )}
      </div>
      <Dialog
        open={Boolean(disable)}
        onOpenChange={(open) => {
          if (!open && !memberAction.isPending) setDisable(undefined);
        }}
      >
        <DialogBackdrop className="fixed inset-0 z-40 bg-black/30" />
        <DialogViewport className="fixed inset-0 z-40 grid place-items-center px-4">
          <DialogContent
            className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl"
            finalFocus={() => menuTrigger.current}
          >
            <DialogTitle className="text-lg font-semibold">Disable comments</DialogTitle>
            <DialogDescription className="mt-3 text-sm text-gray-600">
              {disable?.member.name || "This member"} won’t be able to comment in the future. You
              can re-enable commenting anytime.
            </DialogDescription>
            <label className="mt-5 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={hidePrevious}
                disabled={memberAction.isPending}
                onChange={(event) => setHidePrevious(event.currentTarget.checked)}
              />
              Hide all previous comments
            </label>
            {memberAction.error && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                {memberAction.error.message}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <Button
                className="staff-button-outline"
                disabled={memberAction.isPending}
                onClick={() => {
                  memberAction.reset();
                  setDisable(undefined);
                }}
              >
                Cancel
              </Button>
              <Button
                className="staff-button-primary"
                disabled={memberAction.isPending}
                onClick={() => {
                  if (disable)
                    memberAction.mutate({
                      id: disable.member.id,
                      disabled: true,
                      commentId: disable.commentId,
                    });
                }}
              >
                {memberAction.isPending ? "Saving…" : "Disable comments"}
              </Button>
            </div>
          </DialogContent>
        </DialogViewport>
      </Dialog>
    </main>
  );
}

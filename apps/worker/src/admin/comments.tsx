import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogViewport,
} from "@ui-sdk/react/dialog";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip";
import {
  Check,
  Dot,
  Ellipsis,
  ExternalLink,
  Eye,
  EyeOff,
  MessageCircle,
  MessageCircleOff,
  Pin,
  PinOff,
  Reply,
  ThumbsDown,
  ThumbsUp,
  User,
} from "lucide-react";
import { useState } from "react";
import { adminRequest, getAdmin } from "./api";
import { adminCommentIncludes, CommentThread, ReplyContext, threadHref } from "./comment-thread";
import { answerBody, metricHint, Portrait, timestamp } from "./comment-display";
import { ReportCount } from "./comment-reports";

export interface CommentMember {
  id: string;
  name: string | null;
  email: string;
  can_comment?: boolean;
}

export interface Comment {
  id: string;
  html: string | null;
  status: "published" | "hidden" | "deleted";
  pinned: boolean;
  parent_id: string | null;
  in_reply_to_id?: string | null;
  in_reply_to_snippet?: string | null;
  created_at: string;
  member?: CommentMember | null;
  post?: { title: string; url: string; excerpt?: string; feature_image?: string | null } | null;
  count?: { direct_replies?: number; likes?: number; dislikes?: number; reports?: number };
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

// Ghost bounds the default list to 3,660 publication days, including today.
// View in admin looks up a single ID independently of that window.
function allCommentsFilter() {
  const end = new Date();
  end.setUTCHours(24, 0, 0, 0);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 3660);
  return `created_at:>='${start.toISOString()}'+created_at:<'${end.toISOString()}'`;
}

function postLink({ id, post }: Comment) {
  if (!post?.url || !URL.canParse(post.url, location.origin)) return;
  const url = new URL(post.url, location.origin);
  if (url.protocol !== "https:" && url.protocol !== "http:") return;
  url.hash = `ghost-comments-${id}`;
  return url.href;
}

const menuItem =
  "flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] leading-[19.5px] tracking-[0.1px] whitespace-nowrap outline-hidden hover:bg-[#f7f8f8] focus:bg-[#f7f8f8] data-disabled:opacity-50";

function CommentMetrics({
  comment,
  staffId,
  params,
  inThread,
}: {
  comment: Comment;
  staffId: string;
  params: URLSearchParams;
  inThread: boolean;
}) {
  const { count } = comment;
  const replies = count?.direct_replies ?? 0;
  return (
    <div
      className={
        inThread
          ? "flex items-center gap-6 text-[11px] leading-[16.5px]"
          : params.has("id")
            ? "ml-2 flex items-center gap-6 text-[11px] leading-[16.5px] tabular-nums"
            : "flex items-center gap-3 font-['Koenig_Inter',sans-serif] text-xs sm:gap-5"
      }
    >
      <Tooltip>
        <TooltipTrigger
          data-testid="replies-metric"
          render={replies ? <a href={threadHref(params, comment.id)} /> : <span />}
          className={
            replies
              ? `flex cursor-pointer items-center gap-1 hover:opacity-70 ${inThread ? "focus-visible:outline-auto" : "rounded-[1px] focus-visible:outline-2 focus-visible:outline-black"}`
              : "flex items-center gap-1"
          }
        >
          <Reply size={16} strokeWidth={1.5} aria-hidden />
          <span>{replies}</span>
        </TooltipTrigger>
        <TooltipContent className={metricHint}>
          {replies ? "View replies" : "Replies"}
        </TooltipContent>
      </Tooltip>
      {(
        [
          ["Likes", ThumbsUp, count?.likes],
          ["Dislikes", ThumbsDown, count?.dislikes],
        ] as const
      ).map(([label, Icon, value]) => (
        <span
          key={label}
          aria-label={label}
          data-testid={label.toLowerCase() + "-metric"}
          role="group"
          title={label}
          className="flex items-center gap-1"
        >
          <Icon size={16} strokeWidth={1.5} aria-hidden />
          {value ?? 0}
        </span>
      ))}
      <ReportCount comment={comment} staffId={staffId} />
    </div>
  );
}

export function Comments({ staffId, path }: { staffId: string; path: string }) {
  const params = new URLSearchParams(path.split("?")[1]);
  const selected = /^is:([a-f0-9]{24})$/.exec(params.get("id") ?? "")?.[1];
  const statusFilter = filters.find(({ value }) => value === params.get("filter"))?.value ?? "";
  const filter = selected ? `id:'${selected}'` : statusFilter || allCommentsFilter();
  const listKey = ["admin", "comments", staffId];
  const client = useQueryClient();
  const [disable, setDisable] = useState<{ member: CommentMember; commentId: string }>();
  const [hidePrevious, setHidePrevious] = useState(false);
  const list = useInfiniteQuery({
    queryKey: [...listKey, filter],
    staleTime: selected ? 5 * 60_000 : 0,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      const search = new URLSearchParams({
        limit: !selected && statusFilter ? "30" : "100",
        order: "created_at desc",
        include: adminCommentIncludes,
        filter,
      });
      if (pageParam > 1) search.set("page", String(pageParam));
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

  function actions(comment: Comment, inThread = false) {
    const { id, status, member, pinned, parent_id } = comment;
    const hidden = status === "hidden";
    const url = postLink(comment);
    const compact = inThread || !!selected;
    return (
      <div
        className={
          inThread
            ? "mt-4 flex flex-wrap items-center gap-3 text-[12px] text-[#6a6b6d]"
            : selected
              ? "flex flex-nowrap items-center gap-3 text-xs text-[#6a6b6d]"
              : "flex flex-wrap items-center gap-3 text-sm text-gray-600"
        }
      >
        {status !== "deleted" && (
          <Button
            aria-label={hidden ? "Show" : "Hide"}
            className={
              compact
                ? "flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium shadow-xs ring-1 ring-black/[0.08] hover:bg-black/5"
                : "staff-button-outline flex items-center gap-1.5"
            }
            disabled={working}
            onClick={() => update.mutate({ id, status: hidden ? "published" : "hidden" })}
          >
            {hidden ? (
              <Eye size={compact ? 12 : 16} aria-hidden />
            ) : (
              <EyeOff size={compact ? 12 : 16} aria-hidden />
            )}
            <span className={inThread ? "max-md:hidden" : selected ? "text-[#0b0c0d]" : undefined}>
              {hidden ? "Show" : "Hide"}
            </span>
          </Button>
        )}
        <CommentMetrics comment={comment} staffId={staffId} params={params} inThread={inThread} />
        <Menu>
          <MenuTrigger
            type="button"
            aria-label="Comment actions"
            className="grid size-8 place-items-center rounded-full hover:bg-black/5 focus:ring-1 focus:ring-[#9fa1a4] focus:outline-hidden aria-expanded:bg-black/5"
          >
            <Ellipsis
              size={16}
              className={inThread ? "text-[#6a6b6d]" : "text-[#15171a]"}
              aria-hidden
            />
          </MenuTrigger>
          <MenuContent
            align="start"
            sideOffset={4}
            collisionPadding={0}
            className="z-40 rounded-[10px] border border-black/5 bg-white p-1 font-['Koenig_Inter',sans-serif] shadow-md"
          >
            {url && (
              <MenuItem
                value="post"
                render={<a href={url} target="_blank" rel="noopener noreferrer" />}
                className={menuItem}
              >
                <ExternalLink size={16} aria-hidden /> View on post
              </MenuItem>
            )}
            {member && (
              <MenuItem
                value="member"
                render={<a href={`#/members/${encodeURIComponent(member.id)}`} />}
                className={menuItem}
              >
                <User size={16} aria-hidden /> View member
              </MenuItem>
            )}
            {!parent_id && status !== "deleted" && (
              <MenuItem
                value="pin"
                className={menuItem}
                disabled={working}
                onSelect={() => update.mutate({ id, pinned: !pinned })}
              >
                {pinned ? <PinOff size={16} aria-hidden /> : <Pin size={16} aria-hidden />}
                {pinned ? "Unpin comment" : "Pin comment"}
              </MenuItem>
            )}
            {member && (
              <MenuItem
                value="commenting"
                className={menuItem}
                disabled={working}
                onSelect={() => {
                  memberAction.reset();
                  if (member.can_comment === false) {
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
                {member.can_comment === false ? (
                  <>
                    <MessageCircle size={16} aria-hidden /> Enable commenting
                  </>
                ) : (
                  <>
                    <MessageCircleOff size={16} aria-hidden /> Disable commenting
                  </>
                )}
              </MenuItem>
            )}
          </MenuContent>
        </Menu>
      </div>
    );
  }

  function changeFilter(value: string) {
    update.reset();
    memberAction.reset();
    const search = new URLSearchParams(value ? { filter: value } : {});
    location.hash = value ? `#/comments?${search}` : "#/comments/";
  }

  return (
    <main className="min-w-0 flex-1 px-5 py-6 sm:px-10">
      <div className="mx-auto max-w-[1440px]">
        {selected ? (
          <header className="flex h-14 items-start pt-2 font-['Koenig_Inter',sans-serif]">
            <h1 className="text-[15px] leading-6 font-semibold">Comments</h1>
          </header>
        ) : (
          <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <h1 className="text-2xl font-bold tracking-tight">Comments</h1>
            <label className="flex items-center gap-3 text-sm">
              Status
              <select
                className="publication-input"
                disabled={working}
                value={statusFilter}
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
        )}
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
            className={selected ? "pt-px" : "divide-y divide-black/10 border-y border-black/10"}
          >
            {comments.length === 0 && (
              <p className="px-4 py-10 text-center text-sm text-gray-600">
                {selected ? "Comment not found" : "No comments found."}
              </p>
            )}
            {comments.map((comment) => {
              const { id, status, created_at, pinned, member, post } = comment;
              const hidden = status === "hidden";
              const dim = hidden ? "opacity-50" : "";
              const name = member?.name || "Member";
              return (
                <article
                  key={id}
                  data-testid="comment-list-row"
                  className="flex gap-3 pt-4 pb-8 font-['Koenig_Inter',sans-serif] text-[13px] leading-[1.5] tracking-[0.1px] text-[#0b0c0d] md:py-6"
                >
                  <span className={`mt-0.5 shrink-0 ${dim}`} aria-hidden>
                    <Portrait compact member={member} />
                  </span>
                  <div className="min-w-0 grow">
                    {/* Keep Ghost's text measure next to the thumbnail column and wide analytics rail. */}
                    <div className={selected ? "lg:mr-[152px]" : "lg:mr-[152px] xl:mr-[596px]"}>
                      <header className="flex items-center gap-2">
                        <div className={`flex min-w-0 items-center gap-1 ${dim}`}>
                          <strong className="inline-flex max-w-3/5 shrink-0 items-center gap-1 text-sm leading-5 font-semibold">
                            <span className="truncate">{name}</span>
                            {member?.can_comment === false && (
                              <Tooltip>
                                <TooltipTrigger
                                  render={<span />}
                                  data-testid="commenting-disabled-indicator"
                                  aria-label="Comments disabled"
                                  role="img"
                                >
                                  <MessageCircleOff
                                    size={14}
                                    className="text-[#88898c]"
                                    aria-hidden
                                  />
                                </TooltipTrigger>
                                <TooltipContent className="z-50 rounded-md bg-black px-2 py-1 text-xs text-white">
                                  Comments disabled
                                </TooltipContent>
                              </Tooltip>
                            )}
                          </strong>
                          <Dot size={16} className="shrink-0 text-[#88898c]/50" aria-hidden />
                          <time
                            className="shrink-0 text-xs text-[#88898c]"
                            title={timeFormat.format(new Date(created_at))}
                            dateTime={created_at}
                          >
                            {timestamp(created_at)}
                          </time>
                          {post && (
                            <span className="truncate text-[#626568]">
                              on{" "}
                              <span className={selected ? "font-medium" : undefined}>
                                {post.title}
                              </span>
                            </span>
                          )}
                        </div>
                        {hidden && (
                          <span className="inline-flex h-[18px] shrink-0 items-center rounded-full bg-[#ebecee] px-[7px] text-[11px] font-semibold tracking-normal text-[#0b0c0d]/70">
                            Hidden
                          </span>
                        )}
                        {pinned && <span className="rounded bg-gray-100 px-2 text-xs">Pinned</span>}
                      </header>
                      <ReplyContext comment={comment} params={params} />
                      <div
                        className={`mt-2 mb-3 text-sm leading-[1.5] wrap-break-word [&_blockquote]:border-l-[3px] [&_blockquote]:pl-3 ${dim}`}
                        data-testid="comment-content"
                      >
                        {status === "deleted"
                          ? "This comment has been deleted."
                          : answerBody(comment.html, true)}
                      </div>
                    </div>
                    {actions(comment)}
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {selected && comments && (
          <div className="flex justify-center py-8">
            <Button
              className="h-8 rounded-full px-3 font-['Koenig_Inter',sans-serif] text-[13px] font-medium tracking-[0.1px] shadow-xs ring-1 ring-black/[0.08] hover:bg-black/5"
              onClick={() => changeFilter("")}
            >
              Show all comments
            </Button>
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
      <CommentThread
        params={params}
        staffId={staffId}
        actions={(comment) => actions(comment, true)}
      />
      <Dialog
        open={Boolean(disable)}
        onOpenChange={(open) => {
          if (!open && !memberAction.isPending) setDisable(undefined);
        }}
      >
        <DialogBackdrop className="fixed inset-0 z-40 bg-black/30" />
        <DialogViewport className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto py-[8vmin]">
          <DialogContent
            className="grid w-full max-w-lg gap-5 bg-white p-6 font-['Koenig_Inter',sans-serif] text-[13px] leading-5 font-medium text-[#0b0c0d] shadow-lg sm:rounded-lg"
            finalFocus="none"
          >
            <div className="grid gap-1.5 text-center sm:text-left">
              <DialogTitle className="text-[17px] leading-4 font-semibold tracking-[-0.02em]">
                Disable comments
              </DialogTitle>
              <DialogDescription className="text-[#88898c]">
                {disable?.member.name || "This member"} won&apos;t be able to comment in the future.
                You can re-enable commenting anytime.
              </DialogDescription>
            </div>
            <label
              htmlFor="hide-comments"
              className="flex cursor-pointer items-center gap-2 leading-4"
            >
              <Checkbox
                id="hide-comments"
                className="grid size-4 shrink-0 place-content-center rounded-[3px] border border-[#b3b4b6] bg-white text-white focus:border-[#9fa1a4] focus:ring-2 focus:ring-black/10 focus:outline-hidden aria-checked:border-[#0b0c0d] aria-checked:bg-[#0b0c0d]"
                checked={hidePrevious}
                disabled={memberAction.isPending}
                onCheckedChange={(checked) => setHidePrevious(checked === true)}
              >
                <CheckboxIndicator>
                  <Check size={16} aria-hidden />
                </CheckboxIndicator>
              </Checkbox>
              Hide all previous comments
            </label>
            {memberAction.error && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                {memberAction.error.message}
              </p>
            )}
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end sm:gap-2">
              <Button
                className="h-8 rounded-full bg-white px-3 shadow-xs ring-1 ring-black/10 hover:bg-[#f7f8f8] focus-visible:ring-[#9fa1a4] focus-visible:outline-hidden"
                disabled={memberAction.isPending}
                onClick={() => {
                  memberAction.reset();
                  setDisable(undefined);
                }}
              >
                Cancel
              </Button>
              <Button
                className="h-8 rounded-full bg-[#0b0c0d] px-4 font-semibold text-white hover:bg-black focus-visible:ring-1 focus-visible:ring-[#9fa1a4] focus-visible:outline-hidden"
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

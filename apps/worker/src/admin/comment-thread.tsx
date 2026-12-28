import { useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
  DialogViewport,
} from "@ui-sdk/react/dialog";
import { Dot, LoaderCircle, X } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { getAdmin } from "./api";
import { answerBody, HiddenBadge, Portrait, timestamp } from "./comment-display";
import type { Comment } from "./comments";

type ThreadProps = {
  params: URLSearchParams;
  staffId: string;
  actions: (comment: Comment) => ReactNode;
};

export function threadHref(params: URLSearchParams, id?: string) {
  const next = new URLSearchParams(params);
  if (id) next.set("thread", "is:" + id);
  else next.delete("thread");
  const base = params.has("id") ? "#/comments/" : "#/comments";
  return next.size ? base + "?" + next : base;
}

export function ReplyContext({
  comment,
  params,
}: Pick<ThreadProps, "params"> & { comment: Comment }) {
  const target = comment.in_reply_to_id || comment.parent_id;
  if (!target || !comment.in_reply_to_snippet) return null;
  return (
    <div
      className={`mb-1 line-clamp-1 max-w-3xl text-[#88898c] ${comment.status === "hidden" ? "opacity-50" : ""}`}
    >
      Replied to:&nbsp;
      <a
        data-testid="replied-to-link"
        className="hover:text-[#0b0c0d] focus-visible:outline-auto"
        href={threadHref(params, target)}
      >
        {comment.in_reply_to_snippet}
      </a>
    </div>
  );
}

const metrics = "count.direct_replies,count.likes,count.dislikes,count.reports,parent,in_reply_to";
export const adminCommentIncludes = "member,post,count.replies," + metrics;

function useThreadRead(staffId: string, path: string) {
  return useQuery({
    queryKey: ["admin", "comments", staffId, "thread", path],
    queryFn: ({ signal }) => getAdmin<{ comments: Comment[] }>(path, signal),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

function ThreadRow({
  comment,
  params,
  actions,
  children,
}: Pick<ThreadProps, "params" | "actions"> & {
  comment: Comment;
  children?: ReactNode;
}) {
  const selected = children !== undefined;
  const hidden = comment.status === "hidden";
  const dim = hidden ? "opacity-50" : "";
  return (
    <div className="flex w-full gap-2 md:gap-3">
      <div className="flex shrink-0 flex-col items-center">
        <span className={dim} aria-hidden>
          <Portrait compact member={comment.member} />
        </span>
        {selected && comment.count?.direct_replies ? (
          <div className="mt-3 mb-2 w-px grow bg-linear-to-b from-black/10 from-70% to-transparent md:mt-4" />
        ) : null}
      </div>
      {/* Let the hidden byline use the phone panel's right padding before truncating a long name. */}
      <div
        className={hidden ? "grow max-md:max-w-[calc(100%-0.75rem)] md:min-w-0" : "min-w-0 grow"}
        data-testid={"comment-thread-row-" + comment.id}
      >
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <div className={`flex min-w-0 items-center gap-1 ${hidden ? dim : "max-md:gap-0.5"}`}>
              <span className="truncate font-semibold">{comment.member?.name || "Unknown"}</span>
              <Dot size={16} className="shrink-0 text-[#88898c]/50" aria-hidden />
              <time
                className="shrink-0 text-xs whitespace-nowrap text-[#88898c]"
                dateTime={comment.created_at}
              >
                {timestamp(comment.created_at)}
              </time>
            </div>
            {hidden && <HiddenBadge />}
          </div>
          {selected && (
            <div className="text-xs leading-[18px]">
              <ReplyContext comment={comment} params={params} />
            </div>
          )}
          <div
            className={`mt-2 mb-1 line-clamp-2 wrap-break-word [&_blockquote]:border-l-[3px] [&_blockquote]:pl-3 ${dim}`}
          >
            {answerBody(comment.html, true)}
          </div>
          {actions(comment)}
        </div>
        {children}
      </div>
    </div>
  );
}

function ThreadPanel({ id, params, staffId, actions }: ThreadProps & { id: string }) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const list = new URLSearchParams({
    limit: "100",
    order: "created_at asc",
    include: "member,post," + metrics,
    filter: "(parent_id:" + id + "+in_reply_to_id:null),in_reply_to_id:" + id,
  });
  const detail = new URLSearchParams({ include: adminCommentIncludes });
  const replies = useThreadRead(staffId, "comments/?" + list);
  const selected = useThreadRead(staffId, "comments/" + id + "/?" + detail);
  const comment = selected.data?.comments[0];
  const post = comment?.post;
  function close() {
    location.replace(threadHref(params));
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogBackdrop className="fixed inset-0 z-30 bg-black/10" />
      <DialogViewport className="fixed inset-0 z-30 flex justify-end">
        <DialogContent
          initialFocus={() => closeButton.current}
          finalFocus="none"
          className="h-full w-3/4 overflow-y-auto border-l border-black/[0.08] bg-white px-6 pb-8 font-['Koenig_Inter',sans-serif] text-[13px] leading-[1.5] tracking-[0.1px] text-[#0b0c0d] shadow-lg sm:max-w-[420px]"
        >
          <header className="sticky top-0 z-20 -mx-6 bg-white/60 p-6 text-center backdrop-blur sm:text-left">
            <Button
              ref={closeButton}
              aria-label="Close"
              className="absolute top-4 right-4 opacity-70 hover:opacity-100 focus-visible:bg-black/5 focus-visible:outline-hidden"
              onClick={close}
            >
              <X size={16} aria-hidden />
            </Button>
            <DialogTitle className="text-sm leading-[18px] font-semibold">Thread</DialogTitle>
          </header>
          {post && (
            <>
              <h3 className="truncate text-[17px] leading-[25.5px] font-semibold tracking-[-0.02em]">
                {post.title}
              </h3>
              {post.excerpt && (
                <p className="mt-1 line-clamp-2 text-xs leading-[18px] text-[#88898c]">
                  {post.excerpt}
                </p>
              )}
              <hr className="-mx-6 my-6 border-black/[0.08]" />
            </>
          )}
          {selected.isPending || replies.isPending ? (
            <LoaderCircle aria-label="Loading thread" className="mx-auto my-8 animate-spin" />
          ) : !comment ? (
            <div className="grid justify-items-center gap-2 py-8">
              <h3 className="font-semibold">Thread not found</h3>
              <p>This thread may have been deleted or doesn&apos;t exist.</p>
              <Button className="staff-button-outline" onClick={close}>
                Back to comments
              </Button>
            </div>
          ) : (
            <div data-testid="comment-thread-list">
              <ThreadRow comment={comment} params={params} actions={actions}>
                <div className="mt-7 grid gap-7 md:mt-8">
                  {replies.data?.comments.map((reply) => (
                    <ThreadRow key={reply.id} comment={reply} params={params} actions={actions} />
                  ))}
                </div>
              </ThreadRow>
            </div>
          )}
        </DialogContent>
      </DialogViewport>
    </Dialog>
  );
}

export function CommentThread(props: ThreadProps) {
  const id = /^is:([a-f0-9]{24})$/.exec(props.params.get("thread") ?? "")?.[1];
  return id ? <ThreadPanel {...props} id={id} /> : null;
}

import { useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
  DialogViewport,
} from "@ui-sdk/react/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip";
import { Dot, Flag, LoaderCircle } from "lucide-react";
import { useRef, useState } from "react";
import { answerBody, displayName, metricHint, Portrait, timestamp } from "./comment-display";
import { getAdmin } from "./api";
import type { Comment, CommentMember } from "./comments";

type Props = { comment: Comment; staffId: string };
type Report = { id: string; created_at: string | null; member: CommentMember | null };

function ReportDialog({ comment, staffId, close }: Props & { close: () => void }) {
  const ok = useRef<HTMLButtonElement>(null);
  const count = comment.count?.reports ?? 0;
  const query = useQuery({
    queryKey: ["admin", "comments", staffId, "reports", comment.id, count],
    queryFn: ({ signal }) =>
      getAdmin<{ comment_reports: Report[] }>(
        "comments/" + encodeURIComponent(comment.id) + "/reports/",
        signal,
      ),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogBackdrop className="fixed inset-0 z-40 bg-black/30" />
      <DialogViewport className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto py-[8vmin]">
        <DialogContent
          initialFocus={() => ok.current}
          finalFocus="none"
          className="grid w-full max-w-lg gap-6 bg-white p-6 font-['Koenig_Inter',sans-serif] text-[13px] leading-[1.5] tracking-[0.1px] text-[#0b0c0d] shadow-lg sm:rounded-lg"
        >
          <DialogTitle className="text-center text-[17px] leading-none font-semibold tracking-[-0.01em] sm:text-left">
            {count} {count === 1 ? "report" : "reports"}
          </DialogTitle>
          <div className="flex items-start gap-3 overflow-hidden rounded-md border border-black/[0.08] p-3">
            <Portrait member={comment.member} />
            <div className="flex min-w-0 flex-col gap-2 overflow-hidden text-xs leading-[18px]">
              <div className="flex min-w-0 items-center gap-1 text-[#88898c]">
                <span className="shrink-0 font-semibold text-[#0b0c0d]">
                  {displayName(comment.member)}
                </span>
                <Dot size={16} className="shrink-0 opacity-50" aria-hidden />
                <span className="shrink-0">{timestamp(comment.created_at)}</span>
                <span className="shrink-0">on</span>
                <span className="truncate font-medium text-[#6a6b6d]">
                  {comment.post?.title || "Unknown post"}
                </span>
              </div>
              <div className="line-clamp-2 wrap-break-word">{answerBody(comment.html)}</div>
            </div>
          </div>
          <div className="-mx-1 flex max-h-64 flex-col gap-3 overflow-y-auto px-1 pb-1">
            {query.isPending && (
              <LoaderCircle aria-label="Loading reports" className="mx-auto my-4 animate-spin" />
            )}
            {query.error && <p role="alert">{query.error.message}</p>}
            {query.data?.comment_reports.map(({ id, member, created_at }) => (
              <div key={id} className="flex items-center gap-3">
                <div className="relative shrink-0">
                  <Portrait member={member} />
                  <span className="absolute -right-0.5 -bottom-0.5 grid size-4 place-items-center rounded-full bg-[oklch(0.685_0.2_28)] text-white">
                    <Flag size={10} fill="currentColor" aria-hidden />
                  </span>
                </div>
                <span className="truncate font-medium">{displayName(member)}</span>
                <span className="ml-auto shrink-0 text-xs text-[#88898c]">
                  {timestamp(created_at)}
                </span>
              </div>
            ))}
          </div>
          <Button
            ref={ok}
            onClick={close}
            className="h-8 rounded-full bg-[#0b0c0d] px-4 font-semibold text-white hover:bg-black focus-visible:ring-1 focus-visible:ring-[#9fa1a4] focus-visible:outline-hidden sm:justify-self-end"
          >
            OK
          </Button>
        </DialogContent>
      </DialogViewport>
    </Dialog>
  );
}

export function ReportCount({ comment, staffId }: Props) {
  const [open, setOpen] = useState(false);
  const count = comment.count?.reports ?? 0;
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={count ? <button type="button" onClick={() => setOpen(true)} /> : <span />}
          className={
            count
              ? "flex cursor-pointer items-center gap-1 font-semibold text-[oklch(0.685_0.2_28)] hover:opacity-70 [&[aria-describedby]]:focus-visible:outline-hidden"
              : "flex items-center gap-1"
          }
        >
          <Flag size={16} strokeWidth={1.5} aria-hidden />
          <span>{count}</span>
        </TooltipTrigger>
        <TooltipContent className={metricHint}>{count ? "View reports" : "Reports"}</TooltipContent>
      </Tooltip>
      {open && <ReportDialog comment={comment} staffId={staffId} close={() => setOpen(false)} />}
    </>
  );
}

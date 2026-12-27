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
import { useRef, useState, type ReactNode } from "react";
import { getAdmin } from "./api";
import type { Comment, CommentMember } from "./comments";

type Props = { comment: Comment; staffId: string };
type Report = { id: string; created_at: string | null; member: CommentMember | null };

function timestamp(value: string | null) {
  if (!value) return "Unknown";
  const date = new Date(value);
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (!Number.isFinite(minutes)) return "Unknown";
  if (minutes < 1) return "Just now";
  if (minutes < 60) return minutes + " min ago";
  if (minutes < 1440) return Math.floor(minutes / 60) + " hr ago";
  const days = Math.floor(minutes / 1440);
  if (days === 1) return "Yesterday";
  if (days < 7) return days + " days ago";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: days > 365 ? "numeric" : undefined,
  });
}

// Rebuild only the comment vocabulary. Do not insert reader-supplied
// attributes into the staff document, even on historical rows.
function answerBody(html: string | null) {
  const template = document.createElement("template");
  template.innerHTML = html ?? "";
  function content(parent: Node): ReactNode {
    return Array.from(parent.childNodes, (node, key) => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent;
      if (!(node instanceof Element)) return null;
      switch (node.tagName) {
        case "P":
          return <p key={key}>{content(node)}</p>;
        case "BR":
          return <br key={key} />;
        case "BLOCKQUOTE":
          return <blockquote key={key}>{content(node)}</blockquote>;
        case "A": {
          const href = node.getAttribute("href");
          const url = href && URL.canParse(href, location.href) && new URL(href, location.href);
          if (url && ["https:", "http:", "mailto:"].includes(url.protocol)) {
            return (
              <a
                key={key}
                href={href}
                target="_blank"
                rel="ugc noopener noreferrer nofollow"
                className="no-underline"
              >
                {content(node)}
              </a>
            );
          }
          return node.textContent;
        }
        default:
          return node.textContent;
      }
    });
  }
  return content(template.content);
}

function displayName(member: CommentMember | null | undefined) {
  return member ? member.name?.trim() || member.email || "Unknown Member" : "Deleted member";
}

// Shade selects the fallback palette from the full display name.
const portraits = [
  "bg-[oklch(0.925_0.05_28)] text-[oklch(0.37_0.11_28)]",
  "bg-[#ffe2d5] text-[#682b10]",
  "bg-[#fffbc0] text-[#513d08]",
  "bg-[oklch(0.925_0.04_158)] text-[oklch(0.37_0.088_158)]",
  "bg-[oklch(0.925_0.045_230)] text-[oklch(0.37_0.099_230)]",
  "bg-[oklch(0.925_0.045_280)] text-[oklch(0.37_0.099_280)]",
  "bg-[oklch(0.925_0.045_355)] text-[oklch(0.37_0.099_355)]",
];

function Portrait({ member }: { member?: CommentMember | null }) {
  const name = displayName(member);
  const words = name.split(" ");
  const initials = words.length > 1 ? words[0][0] + words.at(-1)![0] : name.slice(0, 2);
  const seed = member?.name || name;
  let hue = 0;
  for (let i = 0; i < seed.length; i++) hue = seed.charCodeAt(i) + ((hue << 5) - hue);
  return (
    <span
      className={
        "grid size-8 shrink-0 place-items-center rounded-full text-[11px] font-semibold md:text-xs " +
        portraits[Math.abs(hue) % portraits.length]
      }
    >
      {initials.toUpperCase()}
    </span>
  );
}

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
        <TooltipContent className="z-50 rounded-[10px] bg-white px-3 py-1.5 font-['Koenig_Inter',sans-serif] text-[11px] leading-[16.5px] tracking-[0.1px] text-[#0b0c0d] shadow-md ring-1 ring-black/[0.04]">
          {count ? "View reports" : "Reports"}
        </TooltipContent>
      </Tooltip>
      {open && <ReportDialog comment={comment} staffId={staffId} close={() => setOpen(false)} />}
    </>
  );
}

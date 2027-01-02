import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { ChevronRight, History } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { getAdmin } from "../api";
import type { Post } from "./content";
import type { ScheduleClock } from "./schedule";
import { confirmDraftWriter } from "./use-draft";

const snapshot = z.object({
  id: z.string().min(1),
  post_id: z.string(),
  post_status: z.literal("draft"),
  created_at: z.string().refine((value) => Number.isFinite(Date.parse(value))),
  created_at_ts: z
    .number()
    .int()
    .refine((value) => Number.isFinite(new Date(value).getTime())),
  title: z.string().nullable(),
  lexical: z.string().nullable(),
  author: z.object({ name: z.string() }).nullish(),
});
type Snapshot = z.infer<typeof snapshot>;

// Never mount the live editor, execute a card or load a URL from a saved document.
// Only text paragraphs are previewed. Reject unsupported blocks as a whole.
const documentText = z.object({
  root: z.object({
    type: z.literal("root"),
    children: z.array(
      z.object({
        type: z.literal("paragraph"),
        children: z.array(
          z.union([
            z.object({
              type: z.enum(["text", "extended-text"]),
              text: z.string(),
              format: z.unknown().optional(),
            }),
            z.object({ type: z.literal("linebreak") }),
          ]),
        ),
      }),
    ),
  }),
});
export function previewText(lexical: string | null) {
  if (lexical === null) return null;
  try {
    const { root } = documentText.parse(JSON.parse(lexical));
    return root.children.map(({ children }, paragraph) => (
      <Fragment key={paragraph}>
        {paragraph > 0 && "\n\n"}
        {children.map((node, index) => {
          if (node.type === "linebreak") return "\n";
          // Only the two verified Lexical formats. Keep all other runs plain.
          if (node.format === 1) return <strong key={index}>{node.text}</strong>;
          if (node.format === 2) return <em key={index}>{node.text}</em>;
          return node.text;
        })}
      </Fragment>
    ));
  } catch {
    return null;
  }
}

export async function readHistory(post: Post, writer: string, signal: AbortSignal) {
  await confirmDraftWriter(post, writer);
  const { posts } = await getAdmin<{ posts: (Post & { post_revisions: unknown })[] }>(
    "posts/" +
      encodeURIComponent(post.id) +
      "/?formats=lexical&include=post_revisions,post_revisions.author",
    signal,
  );
  const current = posts[0];
  if (
    posts.length !== 1 ||
    current.id !== post.id ||
    current.status !== "draft" ||
    current.updated_at !== post.updated_at
  )
    throw new Error("Draft changed");
  const rows = z.array(snapshot).parse(current.post_revisions);
  if (
    rows.some((row) => row.post_id !== post.id) ||
    new Set(rows.map((row) => row.id)).size !== rows.length
  )
    throw new Error("Invalid revisions");
  // A different tab can change the browser session while history is loading.
  await confirmDraftWriter(post, writer);
  return rows.sort((a, b) => b.created_at_ts - a.created_at_ts);
}

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
function dateLabel(created: number, clock?: ScheduleClock) {
  const iso = new Date(created).toISOString();
  const fields = clock?.fields(iso);
  const date = fields?.date ?? iso.slice(0, 10);
  return dateFormat.format(new Date(date)) + ", " + (fields?.time ?? iso.slice(11, 16));
}

function Versions({ post, writer, clock }: { post: Post; writer: string; clock?: ScheduleClock }) {
  const [versions, setVersions] = useState<Snapshot[]>();
  const [selected, setSelected] = useState<Snapshot>();
  const [failed, setFailed] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    const request = new AbortController();
    pending.current = request;
    readHistory(post, writer, request.signal).then(
      (rows) => {
        if (request.signal.aborted) return;
        setVersions(rows);
        setSelected(rows[0]);
      },
      () => {
        if (!request.signal.aborted) setFailed(true);
      },
    );
    return () => pending.current?.abort();
  }, [post, writer]);

  async function select(row: Snapshot) {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setSelected(undefined);
    try {
      await confirmDraftWriter(post, writer);
      if (!request.signal.aborted) setSelected(row);
    } catch {
      if (!request.signal.aborted) setFailed(true);
    }
  }

  if (failed)
    return (
      <p role="alert" className="p-8 text-sm">
        Post history is unavailable. Close and try again.
      </p>
    );
  if (!versions)
    return (
      <p role="status" className="p-8 text-sm">
        Loading post history…
      </p>
    );
  if (!versions.length) return <p className="p-8 text-sm">This post has no saved versions yet.</p>;
  const text = selected && previewText(selected.lexical);
  return (
    <div className="flex min-h-0 grow flex-col sm:flex-row">
      <div className="min-w-0 flex-1 overflow-y-auto bg-white p-8">
        {selected && (
          <article
            key={selected.id}
            className="mx-auto max-w-[740px] break-words"
            data-testid="post-history-preview"
          >
            <h2
              data-testid="post-history-preview-title"
              className="mb-4 pb-1 text-[28px] leading-[1.18] font-bold tracking-[-0.017em] sm:text-[36px] lg:text-[48px]"
            >
              {selected.title || post.title}
            </h2>
            <div
              data-testid="post-history-preview-body"
              className="font-serif text-[20px] leading-relaxed whitespace-pre-wrap"
            >
              <p>{text ?? "This version cannot be previewed."}</p>
            </div>
          </article>
        )}
      </div>
      <ul
        data-testid="post-history-revision-list"
        className="max-h-[42%] shrink-0 space-y-px overflow-y-auto border-t border-black/10 p-3 sm:max-h-none sm:w-80 sm:border-t-0 sm:border-l"
      >
        {versions.map((row, i) => {
          const name = row.author?.name || "Deleted staff user";
          return (
            <li key={row.id}>
              <Button
                type="button"
                aria-current={selected === row}
                onClick={() => void select(row)}
                className="w-full rounded-md px-3 py-2 text-left text-[13px] leading-[18px] hover:bg-gray-50 aria-[current=true]:bg-[#f3f3f3]"
              >
                <span className="flex items-center gap-2 font-medium">
                  {dateLabel(Date.parse(row.created_at), clock)}
                  {i === 0 && (
                    <span className="rounded-full bg-black/5 px-2 text-[11px]">Latest</span>
                  )}
                </span>
                <span className="mt-1 flex min-h-7 items-center gap-2 text-gray-500">
                  <span
                    aria-hidden
                    className="grid size-6 shrink-0 place-items-center rounded-full bg-sky-100 text-xs font-semibold text-sky-800"
                  >
                    {name
                      .trim()
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((part) => part.charAt(0))
                      .join("")
                      .toUpperCase()}
                  </span>
                  <span className="truncate">{name}</span>
                </span>
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function PostHistory({
  post,
  writer,
  clock,
  disabled,
  open,
  onOpenChange,
}: {
  post: Post;
  writer: string;
  clock?: ScheduleClock;
  disabled: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = () => {
      if (document.hidden) onOpenChange(false);
    };
    document.addEventListener("visibilitychange", close);
    return () => document.removeEventListener("visibilitychange", close);
  }, [open, onOpenChange]);
  return (
    <>
      <Button
        data-testid="settings-post-history-button"
        type="button"
        ref={trigger}
        disabled={disabled}
        onClick={() => onOpenChange(true)}
        className="-mx-2 flex shrink-0 items-center gap-2 rounded-md px-2 py-2 text-sm font-medium hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-gray-500 disabled:opacity-50"
      >
        <History size={16} aria-hidden />
        Post history
        <ChevronRight className="ml-auto" size={16} aria-hidden />
      </Button>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogBackdrop className="fixed inset-0 z-30 bg-black/30" />
        <DialogContent
          data-testid="post-history-modal"
          finalFocus={() => trigger.current}
          onKeyDownCapture={(event) => {
            if (
              (event.ctrlKey || event.metaKey) &&
              ["s", "p", "."].includes(event.key.toLowerCase())
            ) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
          className="fixed inset-0 z-40 flex h-dvh max-h-none w-full max-w-none flex-col overflow-hidden bg-white p-0"
        >
          <header className="flex min-h-16 shrink-0 items-center justify-between border-b border-black/10 px-4">
            <DialogTitle className="text-[15px] font-semibold">Post history</DialogTitle>
            <DialogClose
              type="button"
              className="rounded-full bg-[#101010] px-4 py-1.5 text-[13px] font-semibold text-white hover:bg-gray-800"
            >
              Close
            </DialogClose>
          </header>
          {open && (
            <Versions
              key={post.id + post.updated_at + writer}
              post={post}
              writer={writer}
              clock={clock}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

import { useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogViewport,
} from "@ui-sdk/react/dialog";
import { Check, Link, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { getAdmin } from "../api";
import type { Post } from "../editor/content";
import { formatCount } from "./chart";

function Sharing({ post }: { post: Post }) {
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 2000);
    return () => clearTimeout(timer);
  }, [message]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(post.url);
      setMessage("Copied!");
    } catch {
      setMessage("Could not copy the link.");
    }
  }

  const url = encodeURIComponent(post.url);
  const title = encodeURIComponent(post.title);
  const text = encodeURIComponent(`${post.title} ${post.url}`);
  const links = [
    {
      name: "X",
      href: `https://twitter.com/intent/tweet?text=${title}%0A${url}`,
      icon: (
        <path d="M1 1h4.3L9 6l4.3-5H15L9.8 7l5.3 8h-4.3l-4-5.6L2 15H.5L6 8.4zm2.2 1.2 8.3 11.6h1.4L4.7 2.2z" />
      ),
    },
    {
      name: "Threads",
      href: `https://threads.net/intent/post?text=${text}`,
      icon: (
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="1.35"
          d="M13.4 5.3C12.6 2.5 11 1 8 1 4.1 1 2 3.8 2 8s2 7 6 7c3 0 5.4-1.6 5.4-4 0-2.3-2.4-3.6-5.5-3.3-3.6.4-3.1 4.3-.2 4.1 2.1-.1 3-1.7 2.9-4.1C10.5 4 7.3 3.4 5.6 5.5"
        />
      ),
    },
    {
      name: "Facebook",
      href: `https://www.facebook.com/sharer/sharer.php?u=${url}`,
      icon: (
        <path
          fill="#1977f3"
          d="M9.3 16a8 8 0 1 0-2.6 0v-5.7h-2V8h2V6.2c0-2.3 1.4-3.5 3.5-3.5l1.8.2v2h-1c-1.2 0-1.7.6-1.7 1.5V8h2.2l-.4 2.3H9.3z"
        />
      ),
    },
    {
      name: "LinkedIn",
      href: `https://www.linkedin.com/shareArticle?mini=true&title=${title}&url=${url}`,
      icon: (
        <path
          fill="#007ebb"
          fillRule="evenodd"
          d="M2 0h12q2 0 2 2v12q0 2-2 2H2q-2 0-2-2V2Q0 0 2 0M3.6 2.2a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 1 0 0-2.8M2.4 6h2.4v7.8H2.4zm4 0h2.3v1.1C10 5 13.8 5.3 13.8 9v4.8h-2.4V9.5c0-2.3-2.6-2.1-2.6 0v4.3H6.4z"
        />
      ),
    },
    {
      name: "Bluesky",
      href: `https://bsky.app/intent/compose?text=${text}`,
      icon: (
        <path
          fill="#0085ff"
          d="M8 7C5 2 .9-.8 0 1.9c0 5 .3 8 5 7-6 1-2 6.6.2 5.8C6.6 14.3 7.6 12 8 10.8c.4 1.2 1.4 3.5 2.8 3.9C13 15.5 17 9.9 11 8.9c4.7 1 5-2 5-7C15.1-.8 11 2 8 7"
        />
      ),
    },
  ];
  const Icon = message === "Copied!" ? Check : Link;
  return (
    <footer className="flex flex-col-reverse gap-8 sm:flex-row">
      <div className="flex items-center gap-2">
        {links.map(({ name, href, icon }) => (
          <a
            key={name}
            href={href}
            aria-label={`Share on ${name}`}
            title={`Share on ${name}`}
            target="_blank"
            rel="noopener noreferrer"
            className="grid h-8 w-12 shrink place-items-center rounded-full hover:bg-black/5"
          >
            <svg aria-hidden className="size-4" fill="currentColor" viewBox="0 0 16 16">
              {icon}
            </svg>
          </a>
        ))}
      </div>
      <Button
        type="button"
        className="staff-button-primary grow gap-1.5"
        disabled={!post.url}
        onClick={copyLink}
      >
        <Icon size={14} aria-hidden />
        <span aria-live="polite">{message || "Copy link"}</span>
      </Button>
    </footer>
  );
}

function PublicationDescription({ post }: { post: Post }) {
  const subscribers = post.email?.email_count;
  const published = post.published_at && new Date(post.published_at);
  return (
    <DialogDescription className="mt-2.5 text-[15px] leading-[1.5]">
      Your post was published on your site
      {!!subscribers && (
        <>
          {" and sent to "}
          <strong>
            {formatCount(subscribers)} subscriber{subscribers === 1 ? "" : "s"}
          </strong>
          {post.newsletter?.name && (
            <>
              {" "}
              of <strong>{post.newsletter.name}</strong>
            </>
          )}
          ,
        </>
      )}
      {published && (
        <>
          {published.toDateString() === new Date().toDateString() ? (
            <>
              {" "}
              <strong>today</strong>
            </>
          ) : (
            <>
              {" "}
              on{" "}
              <strong>
                {published.toLocaleDateString("en-US", { month: "long", day: "numeric" })}
              </strong>
            </>
          )}
          {" at "}
          <strong>
            {published.toLocaleTimeString("en-US", {
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            })}
          </strong>
        </>
      )}
      .
    </DialogDescription>
  );
}

export function RepublicationDialog({
  post,
  siteTitle,
  onClose,
  finalFocus,
}: {
  post: Post;
  siteTitle: string;
  onClose: () => void;
  finalFocus: () => HTMLElement | null;
}) {
  const dialogId = useId();
  const { data: total } = useQuery({
    queryKey: ["admin", "analytics", "published-count", dialogId],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const { meta } = await getAdmin<{ meta: { pagination: { total: number } } }>(
        "posts/?filter=status:published&limit=1&fields=id",
        signal,
      );
      return meta.pagination.total;
    },
  });
  const author = post.authors?.map(({ name }) => name).join(", ") || post.primary_author?.name;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogBackdrop className="fixed inset-0 z-50 bg-black/30" />
      <DialogViewport className="fixed inset-0 z-50 flex justify-center pt-[8vmin]">
        <DialogContent
          finalFocus={finalFocus}
          className="relative flex max-h-[calc(100dvh-16vmin)] w-full max-w-[540px] flex-col gap-6 self-start overflow-y-auto bg-white p-8 font-['Koenig_Inter',sans-serif] text-[13px] leading-[18px] text-[#0b0c0d] shadow-lg sm:rounded-lg"
        >
          <button
            type="button"
            aria-label="Close"
            title="Close"
            onClick={onClose}
            className="absolute top-3 right-3 grid size-11 place-items-center text-black/45 hover:text-black"
          >
            <X size={24} strokeWidth={1} aria-hidden />
          </button>
          <header className="pt-1 text-center wrap-anywhere sm:text-left">
            <DialogTitle className="text-[28px] leading-[1.15] font-bold tracking-[-0.01em]">
              <span className="block text-[oklch(0.475_0.136_158)]">Boom! It's out there.</span>
              {total
                ? `That's ${formatCount(total)} post${total === 1 ? "" : "s"} published.`
                : "Spread the word!"}
            </DialogTitle>
            <PublicationDescription post={post} />
          </header>
          <a
            href={post.url}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 overflow-hidden rounded-xl border border-black/[.07] wrap-anywhere hover:border-black/20"
          >
            {post.feature_image && (
              <img className="aspect-video w-full object-cover" src={post.feature_image} alt="" />
            )}
            <div className="p-6 pt-5">
              <h3 className="text-[15px] leading-[22px] font-semibold tracking-[-0.01em]">
                {post.title}
              </h3>
              {post.excerpt && <p className="line-clamp-2 leading-5">{post.excerpt}</p>}
              <div className="mt-2 leading-5">
                <strong>{siteTitle}</strong> • {author}
              </div>
            </div>
          </a>
          <Sharing post={post} />
        </DialogContent>
      </DialogViewport>
    </Dialog>
  );
}

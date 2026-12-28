import type { ReactNode } from "react";
import type { CommentMember } from "./comments";

export const metricHint =
  "z-50 rounded-[10px] bg-white px-3 py-1.5 font-['Koenig_Inter',sans-serif] text-[11px] leading-[16.5px] tracking-[0.1px] text-[#0b0c0d] shadow-md ring-1 ring-black/[0.04]";

export function timestamp(value: string | null) {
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
export function answerBody(html: string | null, underline = false) {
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
                className={underline ? "underline" : "no-underline"}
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

export function displayName(member: CommentMember | null | undefined) {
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

export function HiddenBadge() {
  return (
    <span className="inline-flex h-[18px] shrink-0 items-center rounded-full bg-[#ebecee] px-[7px] text-[11px] font-semibold tracking-normal text-[#0b0c0d]/70">
      Hidden
    </span>
  );
}

export function Portrait({
  member,
  compact,
}: {
  member?: CommentMember | null;
  compact?: boolean;
}) {
  const name = displayName(member);
  const words = name.split(" ");
  const initials = words.length > 1 ? words[0][0] + words.at(-1)![0] : name.slice(0, 2);
  const seed = member?.name || name;
  let hue = 0;
  for (let i = 0; i < seed.length; i++) hue = seed.charCodeAt(i) + ((hue << 5) - hue);
  return (
    <span
      className={
        "grid shrink-0 place-items-center rounded-full text-[11px] font-semibold md:text-xs " +
        (compact ? "size-6 md:size-8 " : "size-8 ") +
        portraits[Math.abs(hue) % portraits.length]
      }
    >
      {initials.toUpperCase()}
    </span>
  );
}

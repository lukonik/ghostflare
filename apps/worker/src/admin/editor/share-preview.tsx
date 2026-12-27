import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip";
import { ExternalLink, Link, Share } from "lucide-react";
import { useState } from "react";
import { previewAudienceParams, type PreviewAudience } from "./newsletter";
import type { SetPreviewNotice } from "./preview-notice";

const itemClass =
  "flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 select-none hover:bg-[#f7f8f8] focus:bg-[#f7f8f8] focus:outline-hidden";

export function SharePreview({
  url,
  audience,
  tier,
  setNotice,
}: {
  url: string | null;
  audience: PreviewAudience;
  tier?: string;
  setNotice: SetPreviewNotice;
}) {
  const [hintOpen, setHintOpen] = useState(false);
  // A missing tier must not turn a restricted choice into a general paid preview.
  const available = url && (audience !== "tier" || tier);
  const link = available ? new URL(url, window.location.origin) : null;
  if (link) link.search = new URLSearchParams(previewAudienceParams(audience, tier)).toString();

  async function copy(href: string) {
    try {
      await navigator.clipboard.writeText(href);
      setNotice({ message: "Preview link copied", error: false });
    } catch {
      setNotice({ message: "Could not copy the preview link", error: true });
    }
  }

  return (
    <Menu>
      <Tooltip open={hintOpen} onOpenChange={setHintOpen}>
        <TooltipTrigger
          render={<MenuTrigger type="button" disabled={!link} />}
          aria-label="Share"
          onFocus={(event) => {
            // The menu returns keyboard focus to its trigger after selection.
            if (event.currentTarget.matches(":focus-visible")) setHintOpen(true);
          }}
          onBlur={() => setHintOpen(false)}
          className="rounded-full p-2 hover:bg-[#f2f3f4] focus-visible:outline-1 focus-visible:outline-black/40 aria-expanded:bg-[#f2f3f4] disabled:opacity-50"
        >
          <Share aria-hidden size={16} />
        </TooltipTrigger>
        <TooltipContent
          side="bottom"
          sideOffset={4}
          className="z-50 rounded-xl border border-black/5 bg-white px-3 py-1.5 text-xs shadow-sm"
        >
          Share
        </TooltipContent>
      </Tooltip>
      {link && (
        <MenuContent
          align="end"
          sideOffset={4}
          className="z-50 rounded-[10px] border border-black/5 bg-white p-1 font-['Koenig_Inter',sans-serif] text-[13px] leading-[19.5px] tracking-[0.1px] shadow-md"
        >
          <MenuItem value="copy" className={itemClass} onSelect={() => void copy(link.href)}>
            <Link aria-hidden size={16} />
            Copy preview link
          </MenuItem>
          <MenuItem
            value="open"
            className={itemClass}
            render={<a href={link.href} target="_blank" rel="noopener noreferrer" />}
          >
            <ExternalLink aria-hidden size={16} />
            Open in new tab
          </MenuItem>
        </MenuContent>
      )}
    </Menu>
  );
}

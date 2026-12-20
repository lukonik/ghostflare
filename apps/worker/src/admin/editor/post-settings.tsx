import { Button } from "@ui-sdk/react/button";
import { X } from "lucide-react";
import { useEffect } from "react";
import type { PostVisibility } from "./posts";

export function PostSettings({
  close,
  canManageAccess,
  disabled,
  visibility,
  onVisibility,
}: {
  close: () => void;
  canManageAccess: boolean;
  disabled: boolean;
  visibility: PostVisibility;
  onVisibility: (visibility: PostVisibility) => void;
}) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.key !== "Escape") return;
      close();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [close]);

  return (
    <aside
      id="post-settings"
      data-testid="post-settings-sidebar"
      aria-labelledby="post-settings-heading"
      className="fixed inset-y-0 top-16 right-0 z-20 flex w-[min(100vw,22rem)] flex-col gap-7 overflow-y-auto border-l border-black/10 bg-white p-6 shadow-lg"
    >
      <header className="flex items-center justify-between">
        <h2 id="post-settings-heading" className="text-lg font-semibold">
          Post settings
        </h2>
        <Button
          type="button"
          aria-label="Close settings"
          onClick={close}
          className="rounded p-1 hover:bg-gray-100"
        >
          <X size={18} aria-hidden />
        </Button>
      </header>
      {canManageAccess && (
        <div>
          <label htmlFor="post-access" className="mb-2 block text-sm font-semibold">
            Post access
          </label>
          <select
            id="post-access"
            data-testid="settings-visibility-select"
            value={visibility}
            disabled={disabled}
            onChange={(event) =>
              onVisibility(event.target.value === "members" ? "members" : "public")
            }
            className="w-full rounded-md border border-black/15 bg-white px-3 py-2 text-sm disabled:opacity-50"
          >
            <option value="public">Public</option>
            <option value="members">Members only</option>
          </select>
        </div>
      )}
    </aside>
  );
}

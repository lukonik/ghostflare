import { Button } from "@ui-sdk/react/button";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { X } from "lucide-react";
import { useEffect } from "react";
import type { SelectedTag } from "../tags/api";
import { AuthorPicker } from "./author-picker";
import {
  editorialResources,
  type EditorialType,
  type PostAuthor,
  type PostVisibility,
} from "./content";
import { utcScheduleFields } from "./schedule";
import { ScheduleFields } from "./schedule-fields";
import { TagPicker } from "./tag-picker";

export function PostSettings({
  type,
  close,
  canManageAccess,
  disabled,
  visibility,
  onVisibility,
  tags,
  onTags,
  tagsDisabled,
  authors,
  onAuthors,
  scheduledAt,
  showTitle,
  onShowTitle,
}: {
  type: EditorialType;
  close: () => void;
  canManageAccess: boolean;
  disabled: boolean;
  visibility: PostVisibility;
  onVisibility: (visibility: PostVisibility) => void;
  tags: readonly SelectedTag[];
  onTags?: (tags: readonly SelectedTag[]) => void;
  tagsDisabled: boolean;
  authors: readonly PostAuthor[];
  onAuthors?: (authors: readonly PostAuthor[]) => void;
  scheduledAt?: string | null;
  showTitle: boolean;
  onShowTitle: (showTitle: boolean) => void;
}) {
  const { singular } = editorialResources[type];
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
      className="fixed inset-y-0 top-16 right-0 z-20 flex w-[min(100vw,22rem)] flex-col gap-7 overflow-y-auto border-l border-black/10 bg-white p-5 shadow-lg lg:inset-y-2 lg:right-2 lg:w-[21.375rem] lg:rounded-xl lg:border lg:border-black/5 lg:bg-[#fafafa] lg:shadow-none"
    >
      <header className="flex items-center justify-between">
        <h2 id="post-settings-heading" className="text-[15px] font-semibold">
          {singular} settings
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
      {scheduledAt && (
        <div className="space-y-2">
          <ScheduleFields
            label="Scheduled date"
            value={utcScheduleFields(scheduledAt)}
            prefix="settings-publish"
          />
          <p data-testid="settings-publish-date-note" className="text-xs text-gray-600">
            Use the publish menu to re-schedule
          </p>
        </div>
      )}
      {onTags && <TagPicker selected={tags} onChange={onTags} disabled={tagsDisabled} />}
      {canManageAccess && (
        <div>
          <label htmlFor="post-access" className="mb-2 block text-sm font-semibold">
            {singular} access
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
      {onAuthors && (
        <AuthorPicker selected={authors} onChange={onAuthors} disabled={tagsDisabled} />
      )}
      {type === "page" && (
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="page-show-title" className="text-sm font-semibold">
            Show title and feature image
          </label>
          <Switch
            id="page-show-title"
            data-testid="settings-show-title-toggle"
            checked={showTitle}
            disabled={disabled}
            onCheckedChange={onShowTitle}
            className="group relative flex h-5 w-9 shrink-0 items-center rounded-full bg-gray-300 p-0.5 aria-checked:bg-emerald-600 disabled:opacity-50"
          >
            <SwitchThumb className="block size-4 rounded-full bg-white shadow transition-transform group-aria-checked:translate-x-4" />
          </Switch>
        </div>
      )}
    </aside>
  );
}

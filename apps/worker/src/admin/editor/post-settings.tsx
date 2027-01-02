import { Button } from "@ui-sdk/react/button";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { SelectedTag } from "../tags/api";
import type { TierReference } from "../tiers/api";
import { KeyboardShortcuts, ShortcutButton } from "./keyboard-shortcuts";
import { PostHistory } from "./post-history";
import { AuthorPicker } from "./author-picker";
import {
  editorialResources,
  visibilityOptions,
  type EditorialType,
  type Post,
  type PostAuthor,
  type PostVisibility,
} from "./content";
import type { ScheduleClock } from "./schedule";
import { ScheduleFields } from "./schedule-fields";
import { TagPicker } from "./tag-picker";
import { TierPicker } from "./tier-picker";

export function PostSettings({
  type,
  close,
  history,
  canManageAccess,
  disabled,
  visibility,
  onVisibility,
  tiers,
  onTiers,
  tags,
  onTags,
  tagsDisabled,
  authors,
  onAuthors,
  scheduledAt,
  clock,
  showTitle,
  onShowTitle,
}: {
  type: EditorialType;
  close: () => void;
  history?: { post: Post; writer: string; disabled: boolean };
  canManageAccess: boolean;
  disabled: boolean;
  visibility: PostVisibility;
  onVisibility: (visibility: PostVisibility) => void;
  tiers: readonly TierReference[];
  onTiers: (tiers: readonly TierReference[]) => void;
  tags: readonly SelectedTag[];
  onTags?: (tags: readonly SelectedTag[]) => void;
  tagsDisabled: boolean;
  authors: readonly PostAuthor[];
  onAuthors?: (authors: readonly PostAuthor[]) => void;
  scheduledAt?: string | null;
  clock?: ScheduleClock;
  showTitle: boolean;
  onShowTitle: (showTitle: boolean) => void;
}) {
  const [showHistory, setShowHistory] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const shortcutRow = useRef<HTMLButtonElement>(null);
  const schedule = scheduledAt && clock?.fields(scheduledAt);
  const { singular } = editorialResources[type];
  const historyDisabled = disabled || !history || history.disabled;
  // A session change or a new pending edit also invalidates an open preview.
  useEffect(() => {
    if (historyDisabled) setShowHistory(false);
  }, [historyDisabled]);

  // Keep the settings controls mounted and restore focus once the row is visible.
  useEffect(() => {
    if (!showShortcuts) return;
    const row = shortcutRow.current;
    return () => row?.focus();
  }, [showShortcuts]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (showHistory || event.defaultPrevented || event.key !== "Escape") return;
      if (showShortcuts) {
        event.preventDefault();
        setShowShortcuts(false);
        return;
      }
      close();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [close, showShortcuts, showHistory]);

  return (
    <aside
      id="post-settings"
      data-testid="post-settings-sidebar"
      aria-label={showShortcuts ? "Keyboard shortcuts" : undefined}
      aria-labelledby={showShortcuts ? undefined : "post-settings-heading"}
      className="fixed inset-y-0 right-0 z-20 flex w-full flex-col overflow-hidden bg-[#fafafa] sm:w-[22rem] sm:border-l sm:border-black/10 sm:shadow-lg lg:inset-y-2 lg:right-2 lg:w-[21.375rem] lg:rounded-xl lg:border lg:border-black/5 lg:shadow-none"
    >
      <div className={showShortcuts ? "hidden" : "flex flex-col gap-7 overflow-y-auto p-5"}>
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
            {schedule ? (
              <ScheduleFields
                label="Scheduled date"
                value={schedule}
                zoneLabel={schedule.label}
                prefix="settings-publish"
              />
            ) : (
              <p role="status">Publication timezone unavailable.</p>
            )}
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
              onChange={(event) => onVisibility(event.target.value as PostVisibility)}
              className="w-full rounded-md border border-black/15 bg-white px-3 py-2 text-sm disabled:opacity-50"
            >
              {Object.entries(visibilityOptions).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {visibility === "tiers" && (
              <TierPicker selected={tiers} disabled={disabled} onChange={onTiers} />
            )}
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
        {history && (
          <PostHistory
            post={history.post}
            writer={history.writer}
            clock={clock}
            disabled={historyDisabled}
            open={showHistory && !historyDisabled}
            onOpenChange={setShowHistory}
          />
        )}
        {type === "post" && (
          <ShortcutButton ref={shortcutRow} onOpen={() => setShowShortcuts(true)} />
        )}
      </div>
      {showShortcuts && (
        <KeyboardShortcuts closeSettings={close} onClose={() => setShowShortcuts(false)} />
      )}
    </aside>
  );
}

import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogViewport,
} from "@ui-sdk/react/dialog";
import { Input } from "@ui-sdk/react/input";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";
import { ChevronRight, Ellipsis, ExternalLink, Trash2 } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { adminRequest } from "../api";
import { tagPath, tagsKey, tagsPath, writeTag, type Tag } from "./api";

const fieldClass =
  "w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm disabled:opacity-60";

function validateName(name: string) {
  const value = name.trim();
  if (!value) return "You must specify a name for the tag.";
  if (value.startsWith(",")) return "Tag names can't start with commas.";
  return "";
}

function previewSlug(name: string) {
  const value = name.trim();
  if (!value) return "";
  const slug = value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return (value.startsWith("#") ? "hash-" + slug : slug).slice(0, 191);
}

export function TagDetail({
  current,
  baseUrl,
  beforeLeave,
  initiallySaved = false,
}: {
  current?: Tag;
  baseUrl: string;
  beforeLeave: RefObject<((next: string) => boolean) | null>;
  initiallySaved?: boolean;
}) {
  const client = useQueryClient();
  const [tag, setTag] = useState(current);
  const [name, setName] = useState(current?.name ?? "");
  const [slug, setSlug] = useState(current?.slug);
  const [description, setDescription] = useState(current?.description ?? "");
  const [saved, setSaved] = useState(initiallySaved);
  const [nameError, setNameError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [working, setWorking] = useState<"save" | "delete">();
  const operation = useRef(false);
  const skipLeave = useRef<string | null>(null);
  const slugEdited = slug !== undefined;
  const displaySlug = slug ?? previewSlug(name);
  const editing =
    name.trim() !== (tag?.name ?? "") ||
    (slugEdited && displaySlug.trim() !== (tag?.slug ?? "")) ||
    description.trim() !== (tag?.description ?? "");
  const internal =
    name.trim().startsWith("#") || (name.trim() === tag?.name && tag.visibility === "internal");
  const archiveUrl =
    baseUrl.replace(/\/$/, "") +
    "/tag/" +
    (displaySlug ? encodeURIComponent(displaySlug) + "/" : "");
  const count = tag?.count?.posts ?? 0;

  useLayoutEffect(() => {
    beforeLeave.current = (next) => {
      if (skipLeave.current === next) {
        skipLeave.current = null;
        return true;
      }
      if (operation.current) return false;
      return !editing || window.confirm("Leave this tag and discard your unsaved changes?");
    };
    return () => {
      beforeLeave.current = null;
    };
  }, [beforeLeave, editing]);

  useEffect(() => {
    if (!editing && !working) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [editing, working]);

  const save = useCallback(async () => {
    if (operation.current || deleteOpen) return;
    const validationError = validateName(name);
    setNameError(validationError);
    setSaveError("");
    if (validationError) {
      setSaved(false);
      return;
    }
    if (tag && !editing) {
      setSaved(true);
      return;
    }
    operation.current = true;
    setWorking("save");
    let redirecting = false;
    try {
      const result = await writeTag({ name, slug: displaySlug, description }, tag);
      void client.invalidateQueries({ queryKey: tagsKey, refetchType: "none" });
      setTag(result);
      setName(result.name);
      setSlug(result.slug);
      setDescription(result.description ?? "");
      // On a slug change the destination form announces Saved once its
      // fresh read completes. Don't announce it on the departing form.
      setSaved(result.slug === tag?.slug);
      if (result.slug !== tag?.slug) {
        const next = tagPath(result.slug);
        skipLeave.current = next;
        location.replace("#" + next);
        history.replaceState({ ...history.state, savedTag: result.slug }, "");
        redirecting = true;
      }
    } catch (cause) {
      setSaveError(
        cause instanceof Error && cause.message ? cause.message : "Couldn’t save the tag.",
      );
    } finally {
      // Navigation refreshes the session before remounting the form. Edits
      // made on the old route during that request would be lost.
      if (!redirecting) {
        operation.current = false;
        setWorking(undefined);
      }
    }
  }, [client, deleteOpen, description, displaySlug, editing, name, tag]);

  useEffect(() => {
    function saveShortcut(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key?.toLowerCase() !== "s")
        return;
      event.preventDefault();
      if (!event.repeat) void save();
    }
    window.addEventListener("keydown", saveShortcut);
    return () => window.removeEventListener("keydown", saveShortcut);
  }, [save]);

  async function deleteTag() {
    if (!tag || operation.current) return;
    operation.current = true;
    setWorking("delete");
    setDeleteError("");
    try {
      await adminRequest("tags/" + encodeURIComponent(tag.id) + "/", "DELETE");
      skipLeave.current = tagsPath;
      void client.invalidateQueries({ queryKey: tagsKey, refetchType: "none" });
      void client.invalidateQueries({ queryKey: ["admin", "posts"] });
      void client.invalidateQueries({ queryKey: ["admin", "pages"] });
      setDeleteOpen(false);
      location.hash = tagsPath;
    } catch (cause) {
      setDeleteError(cause instanceof Error ? cause.message : "Couldn’t delete the tag.");
    } finally {
      operation.current = false;
      setWorking(undefined);
    }
  }

  return (
    <main data-testid="tag-detail" className="min-w-0 flex-1 px-4 py-6 sm:px-10 sm:py-7">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <header className="mb-5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[15px] font-medium text-gray-500">
              <a data-test-link="tags-back" className="hover:underline" href="#/tags">
                Tags
              </a>
              <ChevronRight size={14} aria-hidden />
              <h1 data-testid="tag-detail-title" className="truncate text-[#15171a]">
                {tag ? name || tag.name : "New tag"}
              </h1>
            </div>
            {internal && (
              <span
                data-testid="tag-detail-internal-badge"
                className="mt-2 inline-block rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600"
              >
                Internal
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {tag && (
              <Menu>
                <MenuTrigger
                  type="button"
                  aria-label="Tag actions"
                  disabled={Boolean(working)}
                  className="rounded-full p-1.5 hover:bg-gray-100"
                >
                  <Ellipsis size={18} aria-hidden />
                </MenuTrigger>
                <MenuContent className="min-w-36 rounded-md border border-gray-200 bg-white p-1 shadow-lg">
                  {!internal && (
                    <MenuItem
                      value="archive"
                      render={<a href={tag.url || archiveUrl} target="_blank" rel="noreferrer" />}
                      className="flex cursor-pointer items-center gap-2 rounded p-2 text-sm focus:bg-gray-100"
                    >
                      <ExternalLink size={15} aria-hidden /> View posts
                    </MenuItem>
                  )}
                  <MenuItem
                    value="delete"
                    onSelect={() => {
                      setDeleteError("");
                      setDeleteOpen(true);
                    }}
                    className="flex cursor-pointer items-center gap-2 rounded p-2 text-sm text-red-700 focus:bg-red-50"
                  >
                    <Trash2 size={15} aria-hidden /> Delete tag
                  </MenuItem>
                </MenuContent>
              </Menu>
            )}
            <Button
              type="submit"
              disabled={Boolean(working) || deleteOpen}
              className={
                "h-8 rounded-full px-4 text-sm font-semibold text-white disabled:opacity-50 " +
                (saveError ? "bg-red-700 hover:bg-red-800" : "bg-[#15171a] hover:bg-black")
              }
            >
              {working === "save"
                ? "Saving…"
                : saveError
                  ? "Retry"
                  : saved && !editing
                    ? "Saved"
                    : "Save"}
            </Button>
          </div>
        </header>
        {saveError && (
          <p role="alert" className="mb-4 text-sm text-red-700">
            {saveError}
          </p>
        )}
        <div
          data-testid="tag-core-data-card"
          className="grid max-w-2xl gap-5 rounded-xl border border-black/10 p-4 shadow-xs sm:p-6"
        >
          <div>
            <label htmlFor="tag-name" className="mb-2 block text-sm font-semibold">
              Name
            </label>
            <Input
              id="tag-name"
              aria-describedby={nameError ? "tag-name-error" : undefined}
              aria-invalid={Boolean(nameError)}
              value={name}
              maxLength={191}
              disabled={Boolean(working)}
              className={fieldClass + " aria-invalid:border-red-600"}
              onBlur={() => setNameError(validateName(name))}
              onChange={(event) => {
                setName(event.target.value);
                setSaveError("");
              }}
            />
            {nameError && (
              <p id="tag-name-error" role="alert" className="mt-2 text-sm text-red-700">
                {nameError}
              </p>
            )}
            <p className="mt-2 text-sm text-gray-600">Start with # to create internal tags.</p>
          </div>
          <div>
            <label htmlFor="tag-slug" className="mb-2 block text-sm font-semibold">
              Slug
            </label>
            <Input
              id="tag-slug"
              value={displaySlug}
              maxLength={191}
              disabled={Boolean(working)}
              className={fieldClass}
              onChange={(event) => {
                setSlug(event.target.value);
                setSaveError("");
              }}
            />
            {!internal && (
              <p className="mt-2 text-sm break-all text-gray-600" data-testid="tag-slug-preview">
                {tag?.visibility === "public" && displaySlug === tag.slug ? (
                  <a
                    className="hover:underline"
                    href={tag.url || archiveUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {tag.url || archiveUrl}
                  </a>
                ) : (
                  archiveUrl
                )}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="tag-description" className="mb-2 block text-sm font-semibold">
              Description
            </label>
            <textarea
              id="tag-description"
              value={description}
              maxLength={500}
              disabled={Boolean(working)}
              className={fieldClass + " min-h-24"}
              aria-describedby="tag-description-limit"
              onChange={(event) => {
                setDescription(event.target.value);
                setSaveError("");
              }}
            />
            <p id="tag-description-limit" className="mt-1 text-xs text-gray-500">
              Maximum 500 characters. You’ve used {description.length}
            </p>
          </div>
        </div>
      </form>
      <Dialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!operation.current) setDeleteOpen(open);
        }}
      >
        <DialogBackdrop className="fixed inset-0 bg-black/30" />
        <DialogViewport className="fixed inset-0 grid items-start justify-items-center overflow-y-auto p-4 pt-16">
          <DialogContent
            data-testid="delete-tag-modal"
            className="w-full max-w-lg rounded-lg bg-white p-6 shadow-2xl"
          >
            <DialogTitle className="text-[17px] leading-5 font-semibold">
              Are you sure you want to delete this tag?
            </DialogTitle>
            <DialogDescription className="mt-1 text-sm text-gray-500">
              You’re about to delete the tag <strong>“{tag?.name}”</strong>.{" "}
              {count > 0 && (
                <>
                  It will be removed from{" "}
                  <span data-testid="delete-tag-posts-count">
                    {count.toLocaleString()} {count === 1 ? "post" : "posts"}
                  </span>
                  .{" "}
                </>
              )}
              This is permanent! We warned you, k?
            </DialogDescription>
            {deleteError && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                {deleteError}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <Button
                type="button"
                data-testid="cancel-delete-tag"
                disabled={Boolean(working)}
                className="h-8 rounded-full border border-black/30 px-3 text-sm font-medium"
                onClick={() => setDeleteOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                data-testid="confirm-delete-tag"
                disabled={Boolean(working)}
                className="h-8 rounded-full bg-[#e03333] px-3 text-sm font-semibold text-white disabled:opacity-50"
                onClick={() => void deleteTag()}
              >
                {working === "delete" ? "Deleting…" : "Delete"}
              </Button>
            </div>
          </DialogContent>
        </DialogViewport>
      </Dialog>
    </main>
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { adminRequest, getAdmin } from "./api";
import {
  NavigationSettings,
  useSettingsSaveShortcut,
  type NavigationItem,
  type NavigationKey,
} from "./navigation-settings";

interface Setting {
  key: string;
  value: unknown;
}

interface SettingsResponse {
  settings: Setting[];
}

type PublicationDetails = { title: string; description: string };
type PublicationValues = PublicationDetails &
  Record<NavigationKey, NavigationItem[]> & { comments_enabled: string };
type SettingsEdit = { key: keyof PublicationValues; value: string };

const navigationPath = "/settings/navigation";

function readPublication({ settings }: SettingsResponse): PublicationValues {
  const values = new Map(settings.map(({ key, value }) => [key, value]));
  const readText = (key: keyof PublicationValues) => String(values.get(key) ?? "");
  const readMenu = (key: NavigationKey): NavigationItem[] => {
    const items: unknown = JSON.parse(readText(key) || "[]");
    if (
      !Array.isArray(items) ||
      !items.every(
        (item) =>
          typeof item?.url === "string" &&
          (typeof item.label === "string" ||
            (item.label == null && typeof item.icon === "string" && item.icon.trim())),
      )
    ) {
      throw new Error("Admin could not read the saved navigation.");
    }
    return items.map((item) => ({ ...item, label: item.label ?? "" }));
  };
  return {
    title: readText("title"),
    description: readText("description"),
    navigation: readMenu("navigation"),
    secondary_navigation: readMenu("secondary_navigation"),
    comments_enabled: readText("comments_enabled") || "off",
  };
}

export function PublicationSettings({
  staffId,
  baseUrl,
  screen,
  beforeLeave,
}: {
  staffId: string;
  baseUrl: string;
  screen: string;
  beforeLeave: RefObject<((next: string) => boolean) | null>;
}) {
  const queryClient = useQueryClient();
  const queryKey = ["admin", "publication", staffId];
  const query = useQuery({
    queryKey,
    queryFn: () => getAdmin<SettingsResponse>("settings/"),
    select: readPublication,
  });
  const [draft, setDraft] = useState<Partial<PublicationDetails>>();
  const [commentsDraft, setCommentsDraft] = useState<string>();
  const [error, setError] = useState("");
  const [menuDirty, setMenuDirty] = useState(false);
  const [destination, setDestination] = useState<string>();
  const skipGuard = useRef<string | null>(null);
  const customizeButton = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const values = query.data;
  const showNavigation = screen === navigationPath + "/edit";
  const commentsDirty = commentsDraft !== undefined && commentsDraft !== values?.comments_enabled;
  const dirty = Boolean(menuDirty || commentsDirty || Object.keys(draft ?? {}).length);

  const save = useMutation({
    mutationFn: async (settings: SettingsEdit[]) => {
      const response = await adminRequest("settings/", "PUT", { settings });
      return (JSON.parse(response) as SettingsResponse).settings;
    },
    onSuccess: async (edited, submitted) => {
      await queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData<SettingsResponse>(queryKey, (previous) => {
        const merged = new Map<string, Setting>();
        for (const setting of [...(previous?.settings ?? []), ...submitted, ...edited]) {
          merged.set(setting.key, setting);
        }
        return { settings: [...merged.values()] };
      });
      void queryClient.invalidateQueries({ queryKey: ["session"] });
      if (submitted.some(({ key }) => key === "comments_enabled")) {
        void queryClient.invalidateQueries({ queryKey: ["admin", "comments-mode", staffId] });
      }
    },
  });

  useLayoutEffect(() => {
    beforeLeave.current = (next) => {
      if (skipGuard.current === next) {
        skipGuard.current = null;
        return true;
      }
      if (save.isPending) return false;
      if (!dirty || next.split("?")[0].replace(/\/$/, "") === screen) return true;
      setDestination(next);
      return false;
    };
    return () => {
      beforeLeave.current = null;
    };
  }, [beforeLeave, dirty, save.isPending, screen]);

  useEffect(() => {
    if (!dirty && !save.isPending) return;
    const preventUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", preventUnload);
    return () => window.removeEventListener("beforeunload", preventUnload);
  }, [dirty, save.isPending]);

  function navigate(next: string, confirmed = false) {
    if (confirmed) skipGuard.current = next;
    location.hash = next;
  }

  function cancelTitle() {
    setDraft(undefined);
    setError("");
    save.reset();
  }

  function finishTitle() {
    cancelTitle();
    requestAnimationFrame(() => editButton.current?.focus());
  }

  function saveTitle() {
    if (!values || !draft || !Object.keys(draft).length || save.isPending || showNavigation) return;
    const title = draft.title ?? values.title;
    if (!title) return setError("Please enter a site title.");
    if (title.length < 4) return setError("Please use a site title longer than 3 characters.");
    if (title.length > 63) return setError("Please use a site title shorter than 63 characters.");
    save.mutate(
      Object.entries(draft).map(([key, value]) => ({
        key: key as keyof PublicationDetails,
        value,
      })),
      { onSuccess: finishTitle },
    );
  }

  function saveComments() {
    if (!commentsDirty || !commentsDraft || save.isPending) return;
    save.mutate([{ key: "comments_enabled", value: commentsDraft }], {
      onSuccess: () => setCommentsDraft(undefined),
    });
  }

  useSettingsSaveShortcut(
    (Boolean(draft) || commentsDirty) && !showNavigation && !destination,
    draft ? saveTitle : saveComments,
  );

  return (
    <main className="min-w-0 flex-1 px-6 py-8 sm:px-10 lg:pt-14">
      <div className="mx-auto max-w-[680px]">
        <h1 className="mb-8 text-2xl font-bold tracking-tight lg:mb-10">General settings</h1>
        {query.isPending && <p role="status">Loading settings…</p>}
        {query.error && (
          <p role="alert" className="mb-4 text-sm text-red-700">
            {query.error.message}{" "}
            <Button className="underline" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </p>
        )}
        {values && (
          <>
            <form
              data-testid="title-and-description"
              className="publication-card"
              data-editing={draft ? "true" : undefined}
              onSubmit={(event) => {
                event.preventDefault();
                saveTitle();
              }}
            >
              <header className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold">Title &amp; description</h3>
                  <p className="mt-1 text-sm">
                    The details used to identify your publication around the web
                  </p>
                </div>
                {draft ? (
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      className="publication-action"
                      disabled={save.isPending}
                      onClick={finishTitle}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      className="staff-button-primary publication-save"
                      disabled={save.isPending || Object.keys(draft).length === 0}
                    >
                      {save.isPending ? "Saving..." : "Save"}
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    className="publication-action"
                    ref={editButton}
                    disabled={commentsDirty || save.isPending}
                    onClick={() => setDraft({})}
                  >
                    Edit
                  </Button>
                )}
              </header>
              {draft ? (
                <div className="mt-6 grid gap-6">
                  <div className="grid gap-1.5">
                    <label className="text-sm font-medium" htmlFor="site-title">
                      Site title
                    </label>
                    <Input
                      id="site-title"
                      className="publication-input"
                      autoFocus
                      maxLength={63}
                      placeholder="Site title"
                      value={draft.title ?? values.title}
                      aria-invalid={Boolean(error) || undefined}
                      aria-describedby="site-title-hint"
                      readOnly={save.isPending}
                      onKeyDown={() => setError("")}
                      onValueChange={(title) => {
                        setError("");
                        setDraft({ ...draft, title });
                      }}
                    />
                    <p
                      id="site-title-hint"
                      role={error ? "alert" : undefined}
                      className={error ? "text-xs text-red-700" : "text-xs text-[#626d79]"}
                    >
                      {error || "The name of your site"}
                    </p>
                  </div>
                  <div className="grid gap-1.5">
                    <label className="text-sm font-medium" htmlFor="site-description">
                      Site description
                    </label>
                    <Input
                      id="site-description"
                      className="publication-input"
                      maxLength={200}
                      placeholder="Site description"
                      value={draft.description ?? values.description}
                      aria-describedby="site-description-hint"
                      readOnly={save.isPending}
                      onValueChange={(description) => setDraft({ ...draft, description })}
                    />
                    <p id="site-description-hint" className="text-xs text-[#626d79]">
                      A short description, used in your theme, meta data and search results
                    </p>
                  </div>
                  {save.error && !showNavigation && (
                    <p role="alert" className="text-sm text-red-700">
                      {save.error.message}
                    </p>
                  )}
                </div>
              ) : (
                <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
                  <div className="min-w-0">
                    <dt className="font-semibold">Site title</dt>
                    <dd className="mt-1 wrap-break-word">{values.title}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="font-semibold">Site description</dt>
                    <dd className="mt-1 wrap-break-word">{values.description}</dd>
                  </div>
                </dl>
              )}
            </form>
            <h2 className="mt-12 mb-5 text-2xl font-bold tracking-tight">Site</h2>
            <section className="publication-card mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold">Design &amp; branding</h3>
                <p className="mt-1 text-sm">Change the layout and appearance of your theme</p>
              </div>
              <a href="#/settings/design/edit" className="publication-action">
                Customize
              </a>
            </section>
            <section data-testid="navigation" className="publication-card">
              <header className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold">Navigation</h3>
                  <p className="mt-1 text-sm">Set up primary and secondary menus</p>
                </div>
                <Button
                  type="button"
                  className="publication-action"
                  ref={customizeButton}
                  onClick={() => navigate(navigationPath + "/edit")}
                >
                  Customize
                </Button>
              </header>
            </section>
            <h2 className="mt-12 mb-5 text-2xl font-bold tracking-tight">Membership</h2>
            <form
              className="publication-card mb-4"
              data-testid="access"
              onSubmit={(event) => {
                event.preventDefault();
                saveComments();
              }}
            >
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold">Access</h3>
                  <p className="mt-1 text-sm">Set up who can comment on posts</p>
                </div>
                {commentsDirty && (
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      className="publication-action"
                      disabled={save.isPending}
                      onClick={() => {
                        setCommentsDraft(undefined);
                        save.reset();
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      className="staff-button-primary publication-save"
                      disabled={save.isPending}
                    >
                      {save.isPending ? "Saving..." : "Save"}
                    </Button>
                  </div>
                )}
              </header>
              <div className="mt-4 grid gap-2 sm:grid-cols-2 sm:items-center">
                <label className="text-sm font-medium" htmlFor="publication-comments-mode">
                  Who can comment on posts?
                </label>
                <select
                  id="publication-comments-mode"
                  data-testid="commenting-select"
                  className="publication-input"
                  value={commentsDraft ?? values.comments_enabled}
                  disabled={Boolean(draft) || save.isPending}
                  onChange={(event) => {
                    save.reset();
                    const value = event.currentTarget.value;
                    setCommentsDraft(value === values.comments_enabled ? undefined : value);
                  }}
                >
                  <option value="all">All members</option>
                  <option value="paid">Paid-members only</option>
                  <option value="off">Nobody</option>
                </select>
              </div>
              {commentsDirty && save.error && (
                <p role="alert" className="mt-3 text-sm text-red-700">
                  {save.error.message}
                </p>
              )}
            </form>
            <section className="publication-card flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold">Tiers</h3>
                <p className="mt-1 text-sm">Set prices and manage paid member access</p>
              </div>
              <a href="#/settings/tiers" className="publication-action" aria-label="Manage tiers">
                Manage
              </a>
            </section>
            {showNavigation && (
              <NavigationSettings
                values={values}
                baseUrl={baseUrl}
                isSaving={save.isPending}
                confirmOpen={Boolean(destination)}
                saveError={save.error?.message}
                finalFocus={customizeButton}
                onDirtyChange={setMenuDirty}
                onClose={() => navigate(navigationPath)}
                onSave={async (settings) => {
                  try {
                    if (settings.length) await save.mutateAsync(settings);
                    setMenuDirty(false);
                    save.reset();
                    navigate(navigationPath, true);
                  } catch {
                    // Keep the dialog and its edits available for retry.
                  }
                }}
              />
            )}
          </>
        )}
      </div>
      <Dialog
        open={Boolean(destination)}
        onOpenChange={(open) => !open && setDestination(undefined)}
      >
        <DialogBackdrop className="fixed inset-0 z-40 bg-black/30" />
        <DialogViewport className="fixed inset-0 z-40 grid place-items-center px-4">
          <DialogContent
            data-testid="confirmation-modal"
            className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl"
          >
            <DialogTitle className="text-lg font-semibold">
              Are you sure you want to leave this page?
            </DialogTitle>
            <DialogDescription className="mt-3 text-sm text-[#626d79]">
              Hey there! It looks like you didn't save the changes you made. Save before you go!
            </DialogDescription>
            <div className="mt-5 flex justify-end gap-2">
              <Button
                type="button"
                className="staff-button-outline"
                onClick={() => setDestination(undefined)}
              >
                Stay
              </Button>
              <Button
                type="button"
                className="staff-button-primary bg-red-700"
                onClick={() => {
                  cancelTitle();
                  setCommentsDraft(undefined);
                  setMenuDirty(false);
                  setDestination(undefined);
                  if (destination) navigate(destination, true);
                }}
              >
                Leave
              </Button>
            </div>
          </DialogContent>
        </DialogViewport>
      </Dialog>
    </main>
  );
}

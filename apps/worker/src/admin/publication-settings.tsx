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
import { adminRequest } from "./api";
import {
  NavigationSettings,
  useSettingsSaveShortcut,
  type NavigationItem,
  type NavigationKey,
} from "./navigation-settings";
import { PublicationPrivacyFields } from "./publication-privacy";
import { NewsletterDirectory } from "./newsletter-directory";
import { publicationQuery, type Setting, type SettingsResponse } from "./publication-query";
import { SubscriptionControls, type SubscriptionEdit } from "./subscription-controls";

type PublicationDetails = { title: string; description: string };
type PublicationAccess = {
  is_private: boolean;
  password: string;
  members_signup_access: string;
  default_content_visibility: string;
  default_content_visibility_tiers: string;
  comments_enabled: string;
};
type PublicationValues = PublicationDetails &
  Record<NavigationKey, NavigationItem[]> &
  PublicationAccess & {
    public_hash: string;
    portal_name: boolean;
    editor_default_email_recipients: string;
  };
type SettingsEdit =
  | SubscriptionEdit
  | {
      key: keyof PublicationDetails | NavigationKey | keyof PublicationAccess;
      value: string | boolean;
    };

const navigationPath = "/settings/navigation";
const accessKeys = [
  "is_private",
  "password",
  "members_signup_access",
  "default_content_visibility",
  "default_content_visibility_tiers",
  "comments_enabled",
] as const;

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
    is_private: values.get("is_private") === true,
    password: readText("password"),
    public_hash: readText("public_hash"),
    members_signup_access: readText("members_signup_access"),
    portal_name: values.get("portal_name") === true,
    editor_default_email_recipients: readText("editor_default_email_recipients"),
    default_content_visibility: readText("default_content_visibility"),
    default_content_visibility_tiers: readText("default_content_visibility_tiers"),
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
  const { queryKey, queryFn } = publicationQuery(staffId);
  const query = useQuery({
    queryKey,
    queryFn,
    select: readPublication,
  });
  const [draft, setDraft] = useState<Partial<PublicationDetails>>();
  const [accessDraft, setAccessDraft] = useState<Partial<PublicationAccess>>({});
  const [accessCodeError, setAccessCodeError] = useState("");
  const [error, setError] = useState("");
  const [menuDirty, setMenuDirty] = useState(false);
  const [portalDirty, setPortalDirty] = useState(false);
  const [destination, setDestination] = useState<string>();
  const skipGuard = useRef<string | null>(null);
  const customizeButton = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const values = query.data;
  const showNavigation = screen === navigationPath + "/edit";
  const isPrivate = accessDraft.is_private ?? values?.is_private ?? false;
  const accessCode = accessDraft.password ?? values?.password ?? "";
  const accessEdits = accessKeys.flatMap((key) => {
    const value = accessDraft[key];
    return value !== undefined && value !== values?.[key] ? [{ key, value }] : [];
  });
  const accessDirty = accessEdits.length > 0;
  const dirty = Boolean(menuDirty || portalDirty || accessDirty || Object.keys(draft ?? {}).length);

  async function updateSavedSettings(edited: Setting[], submitted: SettingsEdit[] = []) {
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
  }

  const saveOptions = {
    mutationFn: async (settings: SettingsEdit[]) => {
      const response = await adminRequest("settings/", "PUT", { settings });
      return (JSON.parse(response) as SettingsResponse).settings;
    },
    onSuccess: updateSavedSettings,
  };
  const save = useMutation(saveOptions);
  const saveSubscription = useMutation(saveOptions);
  const regenerate = useMutation({
    mutationFn: async () => {
      const response = await adminRequest("settings/access_code/regenerate/", "POST");
      return (JSON.parse(response) as SettingsResponse).settings;
    },
    onSuccess: async (edited) => {
      await updateSavedSettings(edited);
      // Regeneration persists the new code immediately. Preserve other drafts.
      setAccessDraft((previous) => {
        const next = { ...previous };
        delete next.password;
        return next;
      });
      setAccessCodeError("");
    },
  });
  const busy = save.isPending || saveSubscription.isPending || regenerate.isPending;

  useLayoutEffect(() => {
    beforeLeave.current = (next) => {
      if (skipGuard.current === next) {
        skipGuard.current = null;
        return true;
      }
      if (busy) return false;
      if (!dirty || next.split("?")[0].replace(/\/$/, "") === screen) return true;
      setDestination(next);
      return false;
    };
    return () => {
      beforeLeave.current = null;
    };
  }, [beforeLeave, busy, dirty, screen]);

  useEffect(() => {
    if (!dirty && !busy) return;
    const preventUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", preventUnload);
    return () => window.removeEventListener("beforeunload", preventUnload);
  }, [busy, dirty]);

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
    if (!values || !draft || !Object.keys(draft).length || busy || showNavigation) return;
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

  function changeAccess<K extends keyof PublicationAccess>(key: K, value: PublicationAccess[K]) {
    setAccessDraft((previous) => {
      const next = { ...previous };
      if (value === values?.[key]) delete next[key];
      else next[key] = value;
      return next;
    });
    if (key === "password" || key === "is_private") setAccessCodeError("");
    save.reset();
    regenerate.reset();
  }

  function cancelAccess() {
    setAccessDraft({});
    setAccessCodeError("");
    save.reset();
    regenerate.reset();
  }

  function saveAccess() {
    if (!accessDirty || busy || showNavigation) return;
    if (isPrivate && !accessCode) {
      setAccessCodeError("Enter an access code");
      return;
    }
    save.mutate(accessEdits, { onSuccess: cancelAccess });
  }

  useSettingsSaveShortcut(
    (Boolean(draft) || accessDirty) && !showNavigation && !destination,
    draft ? saveTitle : saveAccess,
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
                      disabled={busy || Object.keys(draft).length === 0}
                    >
                      {save.isPending ? "Saving..." : "Save"}
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    className="publication-action"
                    ref={editButton}
                    disabled={accessDirty || busy}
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
            <h2 id="members" className="mt-12 mb-5 text-2xl font-bold tracking-tight">
              Membership
            </h2>
            <form
              className="publication-card -mx-2 mb-4 sm:mx-0"
              data-testid="access"
              onSubmit={(event) => {
                event.preventDefault();
                saveAccess();
              }}
            >
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold">Access</h3>
                  <p className="mt-1 text-sm">
                    Set up who can browse your site, subscribe, read posts, and comment
                  </p>
                </div>
                {accessDirty && (
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      className="publication-action"
                      disabled={busy}
                      onClick={cancelAccess}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      className="staff-button-primary publication-save"
                      disabled={busy || Boolean(accessCodeError)}
                    >
                      {save.isPending ? "Saving..." : "Save"}
                    </Button>
                  </div>
                )}
              </header>
              <PublicationPrivacyFields
                isPrivate={isPrivate}
                code={accessCode}
                codeError={accessCodeError}
                feedUrl={
                  values.is_private && isPrivate && values.public_hash
                    ? `${baseUrl.replace(/\/$/, "")}/${values.public_hash}/rss`
                    : undefined
                }
                disabled={Boolean(draft) || busy}
                regenerationError={regenerate.isError}
                onDismissRegenerationError={regenerate.reset}
                onVisibilityChange={(value) => changeAccess("is_private", value)}
                subscriptionAccess={
                  accessDraft.members_signup_access ?? values.members_signup_access
                }
                onSubscriptionChange={(value) => changeAccess("members_signup_access", value)}
                postAccess={
                  accessDraft.default_content_visibility ?? values.default_content_visibility
                }
                onPostAccessChange={(value) => changeAccess("default_content_visibility", value)}
                postTiers={
                  accessDraft.default_content_visibility_tiers ??
                  values.default_content_visibility_tiers
                }
                onPostTiersChange={(value) =>
                  changeAccess("default_content_visibility_tiers", value)
                }
                onCodeChange={(value) => changeAccess("password", value)}
                onRegenerate={() => regenerate.mutate()}
              />
              <div className="mt-4 grid gap-4 sm:grid-cols-2 sm:items-center sm:gap-x-[50px]">
                <label className="text-[13px]" htmlFor="publication-comments-mode">
                  Who can comment on posts?
                </label>
                <select
                  id="publication-comments-mode"
                  data-testid="commenting-select"
                  className="publication-input text-[13px]!"
                  value={accessDraft.comments_enabled ?? values.comments_enabled}
                  disabled={Boolean(draft) || busy}
                  onChange={(event) => changeAccess("comments_enabled", event.currentTarget.value)}
                >
                  <option value="all">All members</option>
                  <option value="paid">Paid-members only</option>
                  <option value="off">Nobody</option>
                </select>
              </div>
              {accessDirty && save.error && (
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
            <SubscriptionControls
              screen={screen}
              policy={values.members_signup_access}
              displayName={values.portal_name}
              recipientMode={values.editor_default_email_recipients}
              busy={busy}
              confirmOpen={Boolean(destination)}
              onDirtyChange={setPortalDirty}
              onSave={async (edits) => {
                await saveSubscription.mutateAsync(edits);
              }}
            />
            <NewsletterDirectory
              staffId={staffId}
              screen={screen}
              enabled={values.editor_default_email_recipients !== "disabled"}
              busy={busy || Boolean(destination)}
            />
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
                  cancelAccess();
                  setMenuDirty(false);
                  setPortalDirty(false);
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

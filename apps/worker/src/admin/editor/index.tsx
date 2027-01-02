import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Dialog } from "@ui-sdk/react/dialog";
import { ArrowLeft, EyeOff, PanelRight, TriangleAlert } from "lucide-react";
import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { KoenigAPI } from "@tryghost/koenig-lexical";
import { postAnalyticsUrl } from "../analytics/newsletter-api";
import { AdminError } from "../api";
import { publicationQuery, type SettingsResponse } from "../publication-query";
import { readDefaultAccess } from "../../posts/default-access";
import { staffAccess, type StaffUser } from "../staff-access";
import { ReauthDialog } from "./reauth-dialog";
import { PostSettings } from "./post-settings";
import { FeatureImage } from "./feature-image";
import {
  canEditPost,
  editorialResources,
  loadPost,
  serializeBody,
  usesManualUpdates,
  type EditorialType,
  type Post,
} from "./content";
import { publicationKey, PublishDialog, UnpublishDialog, type Publication } from "./publish";
import { authorsRequired, subjectTooLong, tiersRequired, usePostEditor } from "./use-draft";
import { useNewsletterOptions, type NewsletterSend } from "./newsletter";
import { NewsletterDelivery, newsletterDeliveryKey } from "./newsletter-delivery";
import { useScheduleClock } from "./schedule";
import { PostPreview } from "./post-preview";

export { Posts } from "./posts";

const Body = lazy(() => import("./body").then((module) => ({ default: module.Body })));

function EditorLoading() {
  return (
    <p role="status" className="py-5 text-sm text-gray-500">
      Loading editor…
    </p>
  );
}

class EditorErrorBoundary extends Component<
  { children: ReactNode; onError: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

type LeaveGuard = React.RefObject<(() => Promise<unknown>) | null>;
function newPostAccess({ settings }: SettingsResponse) {
  const read = (key: string) => settings.find((setting) => setting.key === key)?.value;
  const access = readDefaultAccess(
    read("default_content_visibility"),
    read("default_content_visibility_tiers"),
  );
  if (!access) throw new Error("Check the default post access in Membership settings.");
  return access;
}

export function Editor({
  staff,
  type,
  postId,
  returnTo,
  beforeLeave,
  onRepublished,
}: {
  staff: StaffUser;
  type: EditorialType;
  postId?: string;
  returnTo?: string;
  beforeLeave: LeaveGuard;
  onRepublished: (id: string) => void;
}) {
  const { plural, title } = editorialResources[type];
  const post = useQuery({
    queryKey: ["admin", type, postId],
    queryFn: () => loadPost(type, postId!),
    enabled: Boolean(postId),
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const defaults = useQuery({
    ...publicationQuery(staff.id),
    enabled: !postId,
    select: newPostAccess,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const { data, error, refetch } = postId ? post : defaults;
  if (!data) {
    return (
      <main className="px-8 py-6">
        <a href={"#" + (returnTo ?? `/${plural}/`)} className="text-sm font-medium">
          {title}
        </a>
        {error ? (
          <p role="alert" data-testid="editor-load-error" className="py-5 text-red-700">
            {error.message}{" "}
            <Button type="button" className="underline" onClick={() => void refetch()}>
              Retry
            </Button>
          </p>
        ) : (
          <EditorLoading />
        )}
      </main>
    );
  }
  return (
    <EditorAccess
      key={postId}
      staff={staff}
      type={type}
      initial={post.data}
      initialAccess={data}
      beforeLeave={beforeLeave}
      onRepublished={onRepublished}
      returnTo={returnTo}
    />
  );
}

interface PostEditorProps {
  initialAccess: Pick<Post, "visibility" | "tiers">;
  type: EditorialType;
  returnTo?: string;
  initial?: Post;
  beforeLeave: LeaveGuard;
  onRepublished: (id: string) => void;
  staff: StaffUser;
}

function EditorAccess(props: PostEditorProps) {
  const [allowedOnEntry] = useState(() => canEditPost(props.staff, props.initial));
  if (!allowedOnEntry) return <DeniedEditor type={props.type} />;
  return <PostEditor {...props} />;
}

function DeniedEditor({ type }: { type: EditorialType }) {
  const { plural, title } = editorialResources[type];
  useEffect(() => {
    location.replace(`#/${plural}/`);
  }, [plural]);
  return (
    <p role="status" className="p-8">
      Returning to {title}…
    </p>
  );
}

// Ghost remembers a deliberate toggle across posts and pages on desktop.
// On narrow screens the panel covers the editor, so start with it closed.
const settingsKey = "ghost-editor-settings-open";
function initialSettings() {
  try {
    return (
      window.matchMedia("(min-width: 1024px)").matches &&
      localStorage.getItem(settingsKey) === "open"
    );
  } catch {
    return false;
  }
}

function PostEditor({
  initialAccess,
  type,
  returnTo,
  initial,
  beforeLeave,
  onRepublished,
  staff,
}: PostEditorProps) {
  const { plural, title: listTitle, singular } = editorialResources[type];
  const isPage = type === "page";
  const listPath = `/${plural}/`;
  const queryClient = useQueryClient();
  const [initialPost] = useState(initial);
  const [writerId] = useState(staff.id);
  const [title, setTitle] = useState(
    initialPost?.title === "(Untitled)" ? "" : (initialPost?.title ?? ""),
  );
  const [publishOpen, setPublishOpen] = useState(false);
  const [deliveryOpen, setDeliveryOpen] = useState(false);
  const [unpublishOpen, setUnpublishOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(initialSettings);
  const toggleSettings = useCallback((open: boolean) => {
    setSettingsOpen(open);
    try {
      if (window.matchMedia("(min-width: 1024px)").matches)
        localStorage.setItem(settingsKey, open ? "open" : "closed");
    } catch {
      // Storage can be disabled independently of the current panel.
    }
  }, []);
  const [reverted, setReverted] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [openingPreview, setOpeningPreview] = useState(false);
  const [subjectFailure, setSubjectFailure] = useState<string>();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [words, setWords] = useState(0);
  const [selectedWords, setSelectedWords] = useState<number | null>(null);
  const api = useRef<KoenigAPI | null>(null);
  const initialized = useRef(false);
  const titleInput = useRef<HTMLTextAreaElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const publishButton = useRef<HTMLButtonElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const unpublishButton = useRef<HTMLButtonElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const access = staffAccess(staff);
  const editor = usePostEditor(type, initialPost, title, staff, unpublishOpen, initialAccess);
  const editorRef = useRef(editor);
  editorRef.current = editor;
  const published = editor.post?.status === "published";
  const scheduled = editor.post?.status === "scheduled";
  const manualUpdate = usesManualUpdates(editor.post);
  const clock = useScheduleClock(staff.id);
  const scheduledAt = scheduled ? editor.post?.published_at : undefined;
  const canEdit = editor.blockedBy !== "forbidden" && canEditPost(staff, editor.post);
  const canPublish = canEdit && access.canPublish;
  const audienceAvailable = canPublish && !isPage;
  const newsletter = useNewsletterOptions(
    editor.post,
    audienceAvailable && (publishOpen || preview !== null),
    staff.id,
  );
  const canCreditOthers = canEdit && !access.ownPostsOnly;
  const authorsInvalid = canCreditOthers && editor.authors.length === 0;
  const tiersInvalid =
    access.canManagePostAccess && editor.visibility === "tiers" && editor.tiers.length === 0;
  useEffect(() => {
    beforeLeave.current = () => editorRef.current.beforeNavigation();
    return () => {
      beforeLeave.current = null;
    };
  }, [beforeLeave]);

  const registerAPI = useCallback((instance: KoenigAPI | null) => {
    api.current = instance;
    if (!instance || initialized.current) return;
    initialized.current = true;
    editorRef.current.initializeBody(serializeBody(JSON.parse(instance.serialize())).lexical);
    setReady(true);
  }, []);
  const onBodyChange = useCallback((lexical: string, sources: Set<string>) => {
    if (initialized.current) editorRef.current.stageBody(lexical, sources);
  }, []);
  const focusTitle = useCallback(() => titleInput.current?.focus(), []);
  const failEditor = useCallback(() => setFailed(true), []);
  const closeSettings = useCallback(() => {
    toggleSettings(false);
    settingsButton.current?.focus();
  }, [toggleSettings]);

  const requireSettings = useCallback(() => {
    if (!authorsInvalid && !tiersInvalid) return true;
    toggleSettings(true);
    requestAnimationFrame(() => {
      const field = authorsInvalid ? "settings-authors-input" : "settings-visibility-select";
      document.querySelector<HTMLElement>(`[data-testid="${field}"]`)?.focus();
    });
    return false;
  }, [authorsInvalid, tiersInvalid, toggleSettings]);

  function save() {
    if (ready && !failed && canEdit) void editor.flush().catch(() => {});
  }

  async function publish({ publishedAt, send }: { publishedAt?: string; send?: NewsletterSend }) {
    const result = publishedAt
      ? await editor.transitionTo("scheduled", { publishedAt })
      : await editor.transitionTo("published", { send });
    if (audienceAvailable) newsletter.forget(result.id);
    if (!publishedAt && result.email) {
      if (send || result.email.status !== "submitted") {
        void queryClient.invalidateQueries({ queryKey: newsletterDeliveryKey(result.email.id) });
        setDeliveryOpen(true);
        return;
      }
      if (!isPage && access.administrator) {
        onRepublished(result.id);
        location.hash = postAnalyticsUrl(result.id);
        return;
      }
    }
    const { title, url, status, published_at, html, authors } = result;
    queryClient.setQueryData<Publication>(publicationKey(type), {
      title,
      url,
      status,
      published_at,
      html,
      authors,
      emailRequested: Boolean(send),
    });
    location.hash = listPath;
  }

  async function unpublish() {
    await editor.transitionTo("draft");
    setReverted(true);
  }

  const openPreview = useCallback(async () => {
    setOpeningPreview(true);
    setSubjectFailure(undefined);
    try {
      const post = await editorRef.current.beforeNavigation();
      if (post) setPreview("/p/" + encodeURIComponent(post.uuid) + "/");
      else setPreview("");
    } catch (error) {
      // A subject can only be corrected inside Preview. Keep a failed edit
      // reachable without displaying a stale preview or offering Test.
      const current = editorRef.current;
      if (
        current.post &&
        current.subject !== (current.post.email_subject ?? null) &&
        current.subject !== undefined
      ) {
        setSubjectFailure(
          current.subjectInvalid
            ? "Validation failed: " + subjectTooLong
            : error instanceof Error
              ? error.message
              : "Couldn’t save this post.",
        );
        setPreview("/p/" + encodeURIComponent(current.post.uuid) + "/");
      }
    } finally {
      setOpeningPreview(false);
    }
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || typeof event.key !== "string")
        return;
      if (deliveryOpen || editorRef.current.reauthenticating) return;
      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        if (!event.repeat && ready && !failed && canEdit && !publishOpen && !unpublishOpen) {
          void editorRef.current.flush().catch(() => {});
        }
      }
      if (!event.shiftKey && ready && !failed && canEdit && !publishOpen && !unpublishOpen) {
        if (key === "p" && editorRef.current.post && !manualUpdate) {
          event.preventDefault();
          if (!event.repeat && !openingPreview && !editorRef.current.uploading) {
            if (preview !== null) setPreview(null);
            else if (requireSettings()) void openPreview();
          }
        }
        if (key === "." && preview === null) {
          event.preventDefault();
          if (event.repeat) return;
          if (
            settingsOpen &&
            document.getElementById("post-settings")?.contains(document.activeElement)
          ) {
            settingsButton.current?.focus();
          }
          toggleSettings(!settingsOpen);
        }
      }
      if (
        key === "p" &&
        event.shiftKey &&
        canPublish &&
        ready &&
        !failed &&
        !manualUpdate &&
        preview === null &&
        !openingPreview
      ) {
        event.preventDefault();
        if (!event.repeat && !editorRef.current.uploading && requireSettings()) {
          if (editorRef.current.subjectInvalid) void openPreview();
          else setPublishOpen(true);
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    ready,
    failed,
    canEdit,
    canPublish,
    publishOpen,
    deliveryOpen,
    unpublishOpen,
    manualUpdate,
    preview,
    openingPreview,
    openPreview,
    requireSettings,
    settingsOpen,
    toggleSettings,
  ]);

  useEffect(() => {
    if (!reverted) return;
    const timeout = window.setTimeout(() => setReverted(false), 4000);
    return () => window.clearTimeout(timeout);
  }, [reverted]);

  const saveMessage = authorsInvalid
    ? authorsRequired
    : tiersInvalid
      ? tiersRequired
      : editor.subjectInvalid
        ? subjectTooLong
        : editor.saveError instanceof AdminError && editor.saveError.status === 409
          ? `Saving failed! Someone else is editing this ${type}.`
          : editor.saveError?.message;

  return (
    <main
      className={`min-h-screen bg-white ${settingsOpen ? "lg:pr-88" : ""}`}
      data-testid="post-editor"
    >
      <Dialog
        open={preview !== null}
        onOpenChange={(open) => {
          if (!open) setPreview(null);
        }}
      >
        <header className="sticky top-0 z-10 flex min-h-16 items-center justify-between gap-4 bg-white/95 px-4 sm:min-h-[72px] sm:px-6">
          <div className="flex min-w-0 items-center gap-5">
            <a
              href={"#" + (returnTo ?? listPath)}
              aria-label={listTitle}
              className="-mx-2 flex size-8 shrink-0 items-center justify-center rounded-md hover:bg-gray-100"
              onClick={(event) => {
                if (editor.uploading) {
                  event.preventDefault();
                  return;
                }
                if (
                  event.ctrlKey ||
                  event.metaKey ||
                  event.shiftKey ||
                  event.altKey ||
                  manualUpdate ||
                  !ready ||
                  failed
                )
                  return;
                event.preventDefault();
                void editor
                  .flush()
                  .then(() => {
                    location.hash = returnTo ?? listPath;
                  })
                  .catch(() => {});
              }}
            >
              <ArrowLeft size={16} aria-hidden />
            </a>
            <span
              role="status"
              data-testid="editor-status"
              className={`py-2 text-[13px] font-medium [overflow-wrap:anywhere] ${scheduled ? "text-[#00834b]" : "text-gray-500"}`}
            >
              {saveMessage && !editor.reauthenticating ? (
                <span data-testid="editor-save-error" className="text-red-600">
                  <TriangleAlert
                    size={15}
                    aria-hidden
                    className="mr-1.5 inline align-text-bottom"
                  />
                  <span role="alert">{saveMessage}</span>{" "}
                  {!authorsInvalid &&
                    !tiersInvalid &&
                    !editor.subjectInvalid &&
                    !editor.blockedBy && (
                      <Button
                        type="button"
                        className="hover:underline"
                        onClick={() => void editor.retry().catch(() => {})}
                      >
                        Retry
                      </Button>
                    )}
                </span>
              ) : editor.uploading ? (
                `Uploading ${editor.uploadLabel}…`
              ) : editor.saving || editor.reauthenticating ? (
                "Saving…"
              ) : scheduled ? (
                "Scheduled"
              ) : published ? (
                "Published"
              ) : editor.post ? (
                !editor.dirty ? (
                  "Draft - Saved"
                ) : (
                  "Draft"
                )
              ) : null}
            </span>
            {!isPage && editor.post?.email && (
              <NewsletterDelivery
                key={editor.post.email.id}
                email={editor.post.email}
                open={deliveryOpen && !publishOpen}
                onOpenChange={setDeliveryOpen}
                canRetry={canEdit && access.staffSettings && published}
                analyticsHref={
                  access.administrator && published
                    ? `${postAnalyticsUrl(editor.post.id)}/newsletter`
                    : undefined
                }
                finalFocus={() => publishButton.current}
              />
            )}
          </div>
          <div data-testid="editor-header-actions" className="flex items-center gap-2">
            <div className="fixed inset-x-0 bottom-0 flex flex-wrap items-center justify-end gap-2 border-t border-black/5 bg-white/95 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:static sm:border-0 sm:bg-transparent sm:p-0">
              {words > 0 && (
                <span
                  data-testid="editor-word-count"
                  className={`mr-auto whitespace-nowrap pl-1 text-[13px] text-gray-500 sm:fixed sm:right-7 sm:bottom-5 sm:mr-0 ${settingsOpen ? "lg:right-96" : ""}`}
                >
                  {selectedWords === null ? null : `${selectedWords.toLocaleString()} of `}
                  {words.toLocaleString()} {words === 1 ? "word" : "words"}
                </span>
              )}
              {manualUpdate ? (
                <>
                  {published && (
                    <a
                      href={editor.post?.url}
                      target="_blank"
                      rel="noreferrer"
                      className={
                        isPage
                          ? "rounded-md px-3 py-2 text-sm font-semibold hover:bg-gray-100"
                          : "hidden px-3 py-2 text-sm font-semibold sm:inline"
                      }
                    >
                      View {type}
                    </a>
                  )}
                  {canPublish && (
                    <Button
                      ref={unpublishButton}
                      type="button"
                      disabled={!ready || failed || editor.uploading}
                      onClick={() => requireSettings() && setUnpublishOpen(true)}
                      className="rounded-md px-3 py-2 text-sm font-semibold hover:bg-gray-100 disabled:opacity-50"
                    >
                      {scheduled ? "Unschedule" : "Unpublish"}
                    </Button>
                  )}
                </>
              ) : (
                <Button
                  ref={previewButton}
                  type="button"
                  disabled={!ready || failed || !canEdit || openingPreview || editor.uploading}
                  onClick={() => requireSettings() && void openPreview()}
                  className="rounded-md px-3 py-2 text-sm font-semibold hover:bg-gray-100 disabled:opacity-50"
                >
                  Preview
                </Button>
              )}
              {canPublish && (
                <Button
                  ref={publishButton}
                  type="button"
                  disabled={
                    !ready ||
                    failed ||
                    openingPreview ||
                    editor.uploading ||
                    (manualUpdate && (!editor.dirty || editor.saving))
                  }
                  onClick={() => {
                    if (!requireSettings()) return;
                    if (editor.subjectInvalid) return void openPreview();
                    if (manualUpdate) save();
                    else setPublishOpen(true);
                  }}
                  className="rounded-full bg-[#15171a] px-4 py-2 text-sm font-semibold text-white hover:bg-black disabled:opacity-50 sm:bg-transparent sm:text-emerald-700 sm:hover:bg-emerald-50"
                >
                  {manualUpdate ? "Update" : "Publish"}
                </Button>
              )}
              {access.contributor && canEdit && (
                <Button
                  type="button"
                  ref={saveButton}
                  disabled={!ready || failed || editor.saving || editor.uploading}
                  onClick={save}
                  className="min-h-8 rounded-full bg-[#0b0c0d] px-4 text-sm font-semibold text-white hover:bg-black disabled:opacity-50"
                >
                  {editor.saving ? "Saving" : "Save"}
                </Button>
              )}
            </div>
            <Button
              ref={settingsButton}
              type="button"
              aria-label={isPage ? "Settings" : "Post settings"}
              aria-expanded={settingsOpen && ready && !failed && canEdit}
              aria-controls="post-settings"
              data-testid="settings-menu-toggle"
              disabled={!ready || failed || !canEdit}
              onClick={() => toggleSettings(!settingsOpen)}
              className="rounded-md p-2.5 text-gray-600 hover:bg-gray-100 disabled:opacity-50"
            >
              <PanelRight size={16} aria-hidden />
            </Button>
          </div>
        </header>
        {!canEdit && editor.blockedBy !== "forbidden" && (
          <p
            role="alert"
            className="mx-auto max-w-[740px] bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            You no longer have permission to edit this {type}.
          </p>
        )}
        {reverted && (
          <p
            role="status"
            className="fixed bottom-16 left-5 z-20 rounded-lg bg-[#15171a] px-4 py-3 text-sm text-white shadow sm:bottom-5"
          >
            {singular} reverted to a draft.
          </p>
        )}
        <div
          className={`relative mx-auto max-w-[788px] px-8 pb-28 sm:px-6 ${manualUpdate ? "mt-28" : "mt-10"}`}
        >
          {!manualUpdate && (
            <FeatureImage
              image={editor.feature.feature_image}
              alt={editor.feature.feature_image_alt}
              faded={isPage && !editor.showTitle}
              disabled={
                !ready || failed || !canEdit || publishOpen || openingPreview || preview !== null
              }
              onChoose={editor.chooseFeature}
              onAlt={editor.stageFeatureAlt}
              onBlur={editor.saveError ? undefined : save}
            />
          )}
          {isPage && !editor.showTitle && (
            <div className="relative -mx-8 sm:-mx-6">
              <span
                aria-label="Page title is hidden on the site"
                data-testid="title-hidden-indicator"
                role="img"
                className="absolute top-4 left-0 text-gray-500"
              >
                <EyeOff size={16} aria-hidden />
              </span>
            </div>
          )}
          <textarea
            ref={titleInput}
            data-testid="editor-title-input"
            aria-label={`${singular} title`}
            placeholder={`${singular} title`}
            value={title}
            autoFocus={!initialPost}
            readOnly={failed || !canEdit}
            rows={1}
            onChange={(event) => {
              setTitle(event.target.value);
              editor.stageTitle(event.target.value);
            }}
            onBlur={manualUpdate || editor.saveError ? undefined : save}
            onKeyDown={(event) => {
              if (!api.current || event.nativeEvent.isComposing || event.currentTarget.readOnly)
                return;
              const { value, selectionStart } = event.currentTarget;
              const atEnd = selectionStart === value.length;
              const arrow = event.key === "ArrowDown" || event.key === "ArrowRight";
              if (event.key === "Tab" && event.shiftKey && !manualUpdate) return;
              if (event.key !== "Enter" && event.key !== "Tab" && !(arrow && atEnd)) return;
              event.preventDefault();
              if (event.key === "Enter" && !api.current.editorIsEmpty()) {
                api.current.insertParagraphAtTop({ focus: true });
              } else api.current.focusEditor({ position: "top" });
            }}
            className={`mb-4 block w-full resize-none [field-sizing:content] pb-1 text-[1.75rem] leading-[1.18] font-bold tracking-[-0.017em] outline-none placeholder:text-gray-400 min-[502px]:text-[2.25rem] md:text-[3rem] ${isPage && !editor.showTitle ? "opacity-50 focus:opacity-100" : ""}`}
          />
          {failed && (
            <p role="alert" data-testid="editor-load-error" className="py-5 text-sm text-red-700">
              The {type} editor could not load this document.
            </p>
          )}
          <EditorErrorBoundary onError={failEditor}>
            <Suspense fallback={<EditorLoading />}>
              <Body
                type={type}
                visibility={editor.visibility}
                lexical={initialPost?.lexical ?? null}
                readOnly={failed || !canEdit}
                startUpload={editor.startUpload}
                onChange={onBodyChange}
                onError={failEditor}
                focusTitle={focusTitle}
                registerAPI={registerAPI}
                onWordCount={setWords}
                onSelectionWordCount={setSelectedWords}
              />
            </Suspense>
          </EditorErrorBoundary>
        </div>
        <PostPreview
          type={type}
          url={preview}
          post={editor.post}
          newsletter={audienceAvailable ? newsletter : undefined}
          subject={
            audienceAvailable &&
            editor.subject !== undefined &&
            (newsletter.settings.data?.available || subjectFailure)
              ? {
                  value: editor.subject,
                  fallback: editor.post?.title ?? title,
                  invalid: editor.subjectInvalid,
                  preparationError: subjectFailure,
                  saveError: editor.saveError ? saveMessage : undefined,
                  // Ghost counts a conflict as an unsaved change even when
                  // the writer clears the subject back to its original value.
                  pending: editor.dirty || editor.saving || editor.blockedBy === "conflict",
                  change: editor.stageSubject,
                  commit: () => {
                    void editor
                      .flush(!!subjectFailure)
                      .then(() => setSubjectFailure(undefined))
                      .catch(() => {});
                  },
                }
              : undefined
          }
          testEmail={
            access.canSendTestEmail && newsletter.settings.data?.available ? staff.email : undefined
          }
          finalFocus={() => previewButton.current}
          publishOpen={publishOpen}
          onClose={() => {
            setPreview(null);
            previewButton.current?.focus();
          }}
          onPublish={
            canPublish && !manualUpdate && !editor.uploading
              ? () => {
                  setPreview(null);
                  setPublishOpen(true);
                }
              : undefined
          }
        />
      </Dialog>
      {settingsOpen &&
        ready &&
        !failed &&
        canEdit &&
        !unpublishOpen &&
        !publishOpen &&
        preview === null && (
          <PostSettings
            type={type}
            close={closeSettings}
            history={
              type === "post" && editor.post?.status === "draft" && editor.post.lexical != null
                ? {
                    post: editor.post,
                    writer: writerId,
                    disabled:
                      editor.dirty ||
                      !!editor.saveError ||
                      editor.reauthenticating ||
                      staff.id !== writerId,
                  }
                : undefined
            }
            visibility={editor.visibility}
            onVisibility={editor.editVisibility}
            tiers={editor.tiers}
            onTiers={editor.editTiers}
            tags={editor.tags}
            onTags={canEdit && !access.contributor ? editor.editTags : undefined}
            tagsDisabled={editor.uploading}
            authors={editor.authors}
            onAuthors={canCreditOthers ? editor.editAuthors : undefined}
            scheduledAt={scheduledAt}
            clock={clock}
            disabled={editor.uploading || editor.saving}
            canManageAccess={access.canManagePostAccess && canEdit}
            showTitle={editor.showTitle}
            onShowTitle={editor.editShowTitle}
          />
        )}
      {editor.reauthenticating && (
        <ReauthDialog
          email={staff.email}
          onCancel={editor.cancelSignIn}
          onSuccess={editor.resumeDraft}
        />
      )}
      <PublishDialog
        clock={clock}
        type={type}
        open={canPublish && publishOpen && preview === null}
        onClose={() => setPublishOpen(false)}
        onPublish={publish}
        onPrepareEmail={async () => {
          const post = await editor.beforeNavigation();
          if (post?.status !== "draft" || post.email) {
            throw new Error("Save a draft before publishing and emailing.");
          }
        }}
        onPreview={() => void openPreview()}
        openingPreview={openingPreview}
        finalFocus={() => (preview === null ? (publishButton.current ?? saveButton.current) : null)}
        title={title.trim()}
        newsletter={audienceAvailable ? newsletter : undefined}
        post={editor.post}
        canCountRecipients={access.members}
        visibility={editor.visibility}
        tierIds={editor.tiers.map(({ id }) => id)}
      />
      <UnpublishDialog
        clock={clock}
        type={type}
        open={canPublish && unpublishOpen}
        onClose={() => setUnpublishOpen(false)}
        onUnpublish={unpublish}
        finalFocus={() => unpublishButton.current ?? publishButton.current}
        post={editor.post}
      />
    </main>
  );
}

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import {
  ArrowLeft,
  ChevronLeft,
  ExternalLink,
  EyeOff,
  PanelRight,
  Settings,
  X,
} from "lucide-react";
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
import { AdminError } from "../api";
import { staffAccess, type StaffUser } from "../staff-access";
import { PostSettings } from "./post-settings";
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
import { authorsRequired, usePostEditor } from "./use-draft";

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
export function Editor({
  staff,
  type,
  postId,
  beforeLeave,
}: {
  staff: StaffUser;
  type: EditorialType;
  postId?: string;
  beforeLeave: LeaveGuard;
}) {
  const { plural, title } = editorialResources[type];
  const { data, error, refetch } = useQuery({
    queryKey: ["admin", type, postId],
    queryFn: () => loadPost(type, postId!),
    enabled: Boolean(postId),
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  if (postId && !data) {
    return (
      <main className="px-8 py-6">
        <a href={`#/${plural}/`} className="text-sm font-medium">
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
    <EditorAccess key={postId} staff={staff} type={type} initial={data} beforeLeave={beforeLeave} />
  );
}

function EditorAccess(props: {
  type: EditorialType;
  initial?: Post;
  beforeLeave: LeaveGuard;
  staff: StaffUser;
}) {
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
  type,
  initial,
  beforeLeave,
  staff,
}: {
  type: EditorialType;
  initial?: Post;
  beforeLeave: LeaveGuard;
  staff: StaffUser;
}) {
  const { plural, title: listTitle, singular } = editorialResources[type];
  const isPage = type === "page";
  const listPath = `/${plural}/`;
  const queryClient = useQueryClient();
  const [initialPost] = useState(initial);
  const [title, setTitle] = useState(
    initialPost?.title === "(Untitled)" ? "" : (initialPost?.title ?? ""),
  );
  const [publishOpen, setPublishOpen] = useState(false);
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
  const editor = usePostEditor(type, initialPost, title, staff, unpublishOpen);
  const editorRef = useRef(editor);
  editorRef.current = editor;
  const published = editor.post?.status === "published";
  const scheduled = editor.post?.status === "scheduled";
  const manualUpdate = usesManualUpdates(editor.post);
  const scheduledAt = scheduled ? editor.post?.published_at : undefined;
  const canEdit = canEditPost(staff, editor.post);
  const canPublish = canEdit && access.canPublish;
  const canCreditOthers = canEdit && !access.ownPostsOnly;
  const authorsInvalid = canCreditOthers && editor.authors.length === 0;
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

  const requireAuthors = useCallback(() => {
    if (!authorsInvalid) return true;
    toggleSettings(true);
    requestAnimationFrame(() => {
      document.querySelector<HTMLInputElement>('[data-testid="settings-authors-input"]')?.focus();
    });
    return false;
  }, [authorsInvalid, toggleSettings]);

  function save() {
    if (ready && !failed && canEdit) void editor.flush().catch(() => {});
  }

  async function publish(publishedAt?: string) {
    const result = publishedAt
      ? await editor.transitionTo("scheduled", publishedAt)
      : await editor.transitionTo("published");
    const { title, url, status, published_at, html, authors } = result;
    queryClient.setQueryData<Publication>(publicationKey(type), {
      title,
      url,
      status,
      published_at,
      html,
      authors,
    });
    location.hash = listPath;
  }

  async function unpublish() {
    await editor.transitionTo("draft");
    setReverted(true);
  }

  const openPreview = useCallback(async () => {
    setOpeningPreview(true);
    try {
      const post = await editorRef.current.beforeNavigation();
      if (post) setPreview("/p/" + encodeURIComponent(post.uuid) + "/");
      else setPreview("");
    } catch {
      // Save errors appear in the editor status.
    } finally {
      setOpeningPreview(false);
    }
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || typeof event.key !== "string")
        return;
      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        if (!event.repeat && ready && !failed && canEdit && !publishOpen && !unpublishOpen) {
          void editorRef.current.flush().catch(() => {});
        }
      }
      if (!event.shiftKey && ready && !failed && canEdit && !publishOpen && !unpublishOpen) {
        if (isPage && key === "p" && !manualUpdate) {
          event.preventDefault();
          if (!event.repeat && !openingPreview && !editorRef.current.uploading) {
            if (preview === null) void openPreview();
            else setPreview(null);
          }
        }
        if (key === "." && preview === null) {
          event.preventDefault();
          if (!event.repeat) toggleSettings(!settingsOpen);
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
        if (!event.repeat && !editorRef.current.uploading && requireAuthors()) setPublishOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    ready,
    failed,
    isPage,
    canEdit,
    canPublish,
    publishOpen,
    unpublishOpen,
    manualUpdate,
    preview,
    openingPreview,
    openPreview,
    requireAuthors,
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
        <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-4 bg-white/95 px-4 sm:px-7">
          <div className="flex items-center gap-5">
            <a
              href={`#${listPath}`}
              aria-label={isPage ? listTitle : undefined}
              className="flex items-center gap-1 text-sm font-semibold text-gray-700 hover:text-black"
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
                    location.hash = listPath;
                  })
                  .catch(() => {});
              }}
            >
              {isPage ? <ArrowLeft size={17} aria-hidden /> : <ChevronLeft size={17} aria-hidden />}
              {!isPage && listTitle}
            </a>
            <span
              role="status"
              data-testid="editor-status"
              className={`text-sm ${scheduled ? "text-[#00834b]" : "text-gray-500"}`}
            >
              {editor.uploading
                ? `Uploading ${editor.uploadLabel}…`
                : editor.saving
                  ? "Saving…"
                  : scheduled
                    ? "Scheduled"
                    : published
                      ? "Published"
                      : editor.post
                        ? isPage && !editor.dirty
                          ? "Draft - Saved"
                          : "Draft"
                        : isPage
                          ? null
                          : "New post"}
            </span>
          </div>
          <div data-testid="editor-header-actions" className="flex items-center gap-2">
            <div
              className={
                isPage
                  ? "fixed inset-x-0 bottom-0 flex items-center justify-end gap-2 border-t border-black/5 bg-white/95 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:static sm:border-0 sm:bg-transparent sm:p-0"
                  : "contents"
              }
            >
              {isPage && words > 0 && (
                <span
                  data-testid="editor-word-count"
                  className="mr-auto whitespace-nowrap pl-1 text-xs text-gray-500 sm:fixed sm:right-7 sm:bottom-5 sm:mr-0"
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
                      onClick={() => requireAuthors() && setUnpublishOpen(true)}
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
                  onClick={() => void openPreview()}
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
                    if (!requireAuthors()) return;
                    if (manualUpdate) save();
                    else setPublishOpen(true);
                  }}
                  className={
                    isPage
                      ? "rounded-full bg-[#15171a] px-4 py-2 text-sm font-semibold text-white hover:bg-black disabled:opacity-50 sm:bg-transparent sm:text-emerald-700 sm:hover:bg-emerald-50"
                      : "rounded-md bg-[#15171a] px-3 py-2 text-sm font-semibold text-white hover:bg-black disabled:opacity-50"
                  }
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
              {isPage ? <PanelRight size={18} aria-hidden /> : <Settings size={18} aria-hidden />}
            </Button>
          </div>
        </header>
        {!canEdit && (
          <p
            role="alert"
            className="mx-auto max-w-[740px] bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            You no longer have permission to edit this {type}.
          </p>
        )}
        {saveMessage && (
          <p
            role="alert"
            data-testid="editor-save-error"
            className="mx-auto max-w-[740px] bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {saveMessage}{" "}
            {!authorsInvalid && (
              <Button
                type="button"
                className="underline"
                onClick={() => void editor.retry().catch(() => {})}
              >
                Retry
              </Button>
            )}
          </p>
        )}
        {reverted && (
          <p
            role="status"
            className={`fixed left-5 z-20 rounded-lg bg-[#15171a] px-4 py-3 text-sm text-white shadow ${isPage ? "bottom-16 sm:bottom-5" : "bottom-5"}`}
          >
            {singular} reverted to a draft.
          </p>
        )}
        <div className="relative mx-auto mt-12 max-w-[788px] px-6 pb-28 sm:mt-16">
          {isPage && !editor.showTitle && (
            <span
              aria-label="Page title is hidden on the site"
              data-testid="title-hidden-indicator"
              role="img"
              className="absolute top-4 left-0 text-gray-500"
            >
              <EyeOff size={16} aria-hidden />
            </span>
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
            onBlur={manualUpdate ? undefined : save}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                api.current?.focusEditor({ position: "top" });
              }
            }}
            className={`mb-4 block w-full resize-none [field-sizing:content] p-0 text-[2rem] leading-tight font-bold tracking-tight outline-none placeholder:text-gray-400 sm:text-[3rem] ${isPage && !editor.showTitle ? "opacity-50 focus:opacity-100" : ""}`}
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
                lexical={initialPost?.lexical ?? null}
                readOnly={failed || !canEdit}
                startUpload={editor.startUpload}
                onChange={onBodyChange}
                onError={failEditor}
                focusTitle={focusTitle}
                registerAPI={registerAPI}
                onWordCount={isPage ? setWords : undefined}
                onSelectionWordCount={isPage ? setSelectedWords : undefined}
              />
            </Suspense>
          </EditorErrorBoundary>
        </div>
        <DialogBackdrop className={`fixed inset-0 bg-black/45 ${isPage ? "z-30" : ""}`} />
        <DialogContent
          data-testid="post-preview-modal"
          finalFocus={() => previewButton.current}
          className={`m-auto h-[calc(100%-2rem)] max-h-none w-[calc(100%-2rem)] max-w-[1120px] overflow-hidden rounded-xl bg-[#f5f5f5] p-0 shadow-2xl ${isPage || publishOpen ? "fixed inset-0 z-40" : ""}`}
        >
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between gap-3 border-b border-black/10 bg-white px-5 py-4">
              <DialogTitle className="text-base font-semibold">Preview</DialogTitle>
              <div className="flex items-center gap-4">
                {preview && (
                  <a
                    href={preview}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 text-sm font-medium"
                  >
                    Open preview in new tab <ExternalLink aria-hidden size={14} />
                  </a>
                )}
                <DialogClose
                  type="button"
                  aria-label={isPage ? "Close" : "Close preview"}
                  className="rounded p-1 text-gray-600 hover:bg-gray-100"
                >
                  <X aria-hidden size={20} />
                </DialogClose>
                {(isPage || publishOpen) && canPublish && !manualUpdate && (
                  <Button
                    type="button"
                    className="rounded-md bg-[#15171a] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    disabled={!preview || editor.uploading}
                    onClick={() => {
                      setPreview(null);
                      setPublishOpen(true);
                    }}
                  >
                    {publishOpen ? "Back to publishing" : "Publish"}
                  </Button>
                )}
              </div>
            </div>
            {preview ? (
              <div data-testid="post-preview-browser" className="min-h-0 flex-1 bg-white">
                <iframe
                  data-testid="post-preview-browser-frame"
                  title={`${singular} preview`}
                  src={preview}
                  sandbox="allow-same-origin"
                  className="h-full w-full border-0"
                  onLoad={(event) => {
                    event.currentTarget.contentWindow?.addEventListener("keydown", (key) => {
                      if (key.key === "Escape") {
                        setPreview(null);
                        previewButton.current?.focus();
                      }
                    });
                  }}
                />
              </div>
            ) : (
              <p data-testid="post-preview-unavailable" className="m-auto text-sm text-gray-600">
                A {type} gets its preview link the first time it is saved.
              </p>
            )}
          </div>
        </DialogContent>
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
            visibility={editor.visibility}
            onVisibility={editor.editVisibility}
            tags={editor.tags}
            onTags={canEdit && !access.contributor ? editor.editTags : undefined}
            tagsDisabled={editor.uploading}
            authors={editor.authors}
            onAuthors={canCreditOthers ? editor.editAuthors : undefined}
            scheduledAt={scheduledAt}
            disabled={editor.uploading || editor.saving}
            canManageAccess={access.canManagePostAccess && canEdit}
            showTitle={editor.showTitle}
            onShowTitle={editor.editShowTitle}
          />
        )}
      <PublishDialog
        type={type}
        open={canPublish && publishOpen && preview === null}
        onClose={() => setPublishOpen(false)}
        onPublish={publish}
        onPreview={() => void openPreview()}
        openingPreview={openingPreview}
        finalFocus={() => (preview === null ? (publishButton.current ?? saveButton.current) : null)}
        title={title.trim()}
      />
      <UnpublishDialog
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

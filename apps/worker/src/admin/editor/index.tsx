import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { ChevronLeft, ExternalLink, Settings, X } from "lucide-react";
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
import { canEditPost, loadPost, postKey, type Post } from "./posts";
import { publicationKey, PublishDialog, UnpublishDialog } from "./publish";
import { usePostEditor } from "./use-draft";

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
  postId,
  beforeLeave,
}: {
  staff: StaffUser;
  postId?: string;
  beforeLeave: LeaveGuard;
}) {
  const { data, error, refetch } = useQuery({
    queryKey: postKey(postId),
    queryFn: () => loadPost(postId!),
    enabled: Boolean(postId),
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  if (postId && !data) {
    return (
      <main className="px-8 py-6">
        <a href="#/posts/" className="text-sm font-medium">
          Posts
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
  return <EditorAccess key={postId} staff={staff} initial={data} beforeLeave={beforeLeave} />;
}

function EditorAccess(props: { initial?: Post; beforeLeave: LeaveGuard; staff: StaffUser }) {
  const [allowedOnEntry] = useState(() => canEditPost(props.staff, props.initial));
  if (!allowedOnEntry) return <DeniedEditor />;
  return <PostEditor {...props} />;
}

function DeniedEditor() {
  useEffect(() => {
    location.replace("#/posts/");
  }, []);
  return (
    <p role="status" className="p-8">
      Returning to Posts…
    </p>
  );
}

function PostEditor({
  initial,
  beforeLeave,
  staff,
}: {
  initial?: Post;
  beforeLeave: LeaveGuard;
  staff: StaffUser;
}) {
  const queryClient = useQueryClient();
  const [initialPost] = useState(initial);
  const [title, setTitle] = useState(
    initialPost?.title === "(Untitled)" ? "" : (initialPost?.title ?? ""),
  );
  const [publishOpen, setPublishOpen] = useState(false);
  const [unpublishOpen, setUnpublishOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reverted, setReverted] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [openingPreview, setOpeningPreview] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const api = useRef<KoenigAPI | null>(null);
  const initialized = useRef(false);
  const titleInput = useRef<HTMLTextAreaElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const publishButton = useRef<HTMLButtonElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const unpublishButton = useRef<HTMLButtonElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const access = staffAccess(staff);
  const editor = usePostEditor(initialPost, title, access.ownPostsOnly ? staff.id : undefined);
  const editorRef = useRef(editor);
  editorRef.current = editor;
  const published = editor.post?.status === "published";
  const canEdit = canEditPost(staff, editor.post);
  const canPublish = canEdit && access.canPublish;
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
    editorRef.current.initializeBody(instance.serialize());
    setReady(true);
  }, []);
  const onBodyChange = useCallback((lexical: string, sources: Set<string>) => {
    if (initialized.current) editorRef.current.stageBody(lexical, sources);
  }, []);
  const focusTitle = useCallback(() => titleInput.current?.focus(), []);
  const failEditor = useCallback(() => setFailed(true), []);
  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
    settingsButton.current?.focus();
  }, []);

  function save() {
    if (ready && !failed && canEdit) void editor.flush().catch(() => {});
  }

  async function publish() {
    const { title, url } = await editor.transitionTo("published");
    queryClient.setQueryData(publicationKey, { title, url });
    location.hash = "/posts/";
  }

  async function unpublish() {
    await editor.transitionTo("draft");
    setReverted(true);
  }

  async function openPreview() {
    setOpeningPreview(true);
    try {
      const post = await editor.flush();
      if (post) setPreview("/p/" + encodeURIComponent(post.uuid) + "/");
      else setPreview("");
    } catch {
      // Save errors appear in the editor status.
    } finally {
      setOpeningPreview(false);
    }
  }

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
      if (
        key === "p" &&
        event.shiftKey &&
        canPublish &&
        ready &&
        !failed &&
        !published &&
        preview === null &&
        !openingPreview
      ) {
        event.preventDefault();
        if (!event.repeat && !editorRef.current.uploading) setPublishOpen(true);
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
    unpublishOpen,
    published,
    preview,
    openingPreview,
  ]);

  useEffect(() => {
    if (!reverted) return;
    const timeout = window.setTimeout(() => setReverted(false), 4000);
    return () => window.clearTimeout(timeout);
  }, [reverted]);

  const saveMessage =
    editor.saveError instanceof AdminError && editor.saveError.status === 409
      ? "Saving failed! Someone else is editing this post."
      : editor.saveError?.message;

  return (
    <main className="min-h-screen bg-white" data-testid="post-editor">
      <Dialog
        open={preview !== null}
        onOpenChange={(open) => {
          if (!open) setPreview(null);
        }}
      >
        <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-4 bg-white/95 px-4 sm:px-7">
          <div className="flex items-center gap-5">
            <a
              href="#/posts/"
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
                  published ||
                  !ready ||
                  failed
                )
                  return;
                event.preventDefault();
                void editor
                  .flush()
                  .then(() => {
                    location.hash = "/posts/";
                  })
                  .catch(() => {});
              }}
            >
              <ChevronLeft size={17} aria-hidden />
              Posts
            </a>
            <span role="status" data-testid="editor-status" className="text-sm text-gray-500">
              {editor.uploading
                ? "Uploading image…"
                : editor.saving
                  ? "Saving…"
                  : published
                    ? "Published"
                    : editor.post
                      ? "Draft"
                      : "New post"}
            </span>
          </div>
          <div data-testid="editor-header-actions" className="flex items-center gap-2">
            {published ? (
              <>
                <a
                  href={editor.post?.url}
                  target="_blank"
                  rel="noreferrer"
                  className="hidden px-3 py-2 text-sm font-semibold sm:inline"
                >
                  View post
                </a>
                {canPublish && (
                  <Button
                    ref={unpublishButton}
                    type="button"
                    disabled={!ready || failed || editor.uploading}
                    onClick={() => setUnpublishOpen(true)}
                    className="rounded-md px-3 py-2 text-sm font-semibold hover:bg-gray-100 disabled:opacity-50"
                  >
                    Unpublish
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
                  (published && (!editor.dirty || editor.saving))
                }
                onClick={published ? save : () => setPublishOpen(true)}
                className="rounded-md bg-[#15171a] px-3 py-2 text-sm font-semibold text-white hover:bg-black disabled:opacity-50"
              >
                {published ? "Update" : "Publish"}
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
            <Button
              ref={settingsButton}
              type="button"
              aria-label="Post settings"
              aria-expanded={settingsOpen}
              aria-controls="post-settings"
              data-testid="settings-menu-toggle"
              disabled={!ready || failed || !canEdit}
              onClick={() => setSettingsOpen((open) => !open)}
              className="rounded-md p-2.5 text-gray-600 hover:bg-gray-100 disabled:opacity-50"
            >
              <Settings size={18} aria-hidden />
            </Button>
          </div>
        </header>
        {!canEdit && (
          <p
            role="alert"
            className="mx-auto max-w-[740px] bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            You no longer have permission to edit this post.
          </p>
        )}
        {saveMessage && (
          <p
            role="alert"
            data-testid="editor-save-error"
            className="mx-auto max-w-[740px] bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {saveMessage}{" "}
            <Button
              type="button"
              className="underline"
              onClick={() => void editor.retry().catch(() => {})}
            >
              Retry
            </Button>
          </p>
        )}
        {reverted && (
          <p
            role="status"
            className="fixed bottom-5 left-5 z-20 rounded-lg bg-[#15171a] px-4 py-3 text-sm text-white shadow"
          >
            Post reverted to a draft.
          </p>
        )}
        <div className="mx-auto mt-12 max-w-[788px] px-6 pb-28 sm:mt-16">
          <textarea
            ref={titleInput}
            data-testid="editor-title-input"
            aria-label="Post title"
            placeholder="Post title"
            value={title}
            autoFocus={!initialPost}
            readOnly={failed || !canEdit}
            rows={1}
            onChange={(event) => {
              setTitle(event.target.value);
              editor.stageTitle(event.target.value);
            }}
            onBlur={published ? undefined : save}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                api.current?.focusEditor({ position: "top" });
              }
            }}
            className="mb-4 block w-full resize-none [field-sizing:content] p-0 text-[2rem] leading-tight font-bold tracking-tight outline-none placeholder:text-gray-400 sm:text-[3rem]"
          />
          {failed && (
            <p role="alert" data-testid="editor-load-error" className="py-5 text-sm text-red-700">
              The post editor could not load this document.
            </p>
          )}
          <EditorErrorBoundary onError={failEditor}>
            <Suspense fallback={<EditorLoading />}>
              <Body
                lexical={initialPost?.lexical ?? null}
                readOnly={failed || !canEdit}
                startImage={editor.startImage}
                onChange={onBodyChange}
                onError={failEditor}
                focusTitle={focusTitle}
                registerAPI={registerAPI}
              />
            </Suspense>
          </EditorErrorBoundary>
        </div>
        <DialogBackdrop className="fixed inset-0 bg-black/45" />
        <DialogContent
          data-testid="post-preview-modal"
          finalFocus={() => previewButton.current}
          className="m-auto h-[calc(100%-2rem)] max-h-none w-[calc(100%-2rem)] max-w-[1120px] overflow-hidden rounded-xl bg-[#f5f5f5] p-0 shadow-2xl"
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
                  aria-label="Close preview"
                  className="rounded p-1 text-gray-600 hover:bg-gray-100"
                >
                  <X aria-hidden size={20} />
                </DialogClose>
              </div>
            </div>
            {preview ? (
              <div data-testid="post-preview-browser" className="min-h-0 flex-1 bg-white">
                <iframe
                  data-testid="post-preview-browser-frame"
                  title="Post preview"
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
                A post gets its preview link the first time it is saved.
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
      {settingsOpen && !unpublishOpen && !publishOpen && preview === null && (
        <PostSettings
          close={closeSettings}
          visibility={editor.visibility}
          onVisibility={editor.editVisibility}
          disabled={editor.uploading || editor.saving}
          canManageAccess={access.canManagePostAccess && canEdit}
        />
      )}
      <PublishDialog
        open={canPublish && publishOpen}
        onClose={() => setPublishOpen(false)}
        onPublish={publish}
        finalFocus={() => publishButton.current ?? saveButton.current}
        title={title.trim()}
      />
      <UnpublishDialog
        open={canPublish && unpublishOpen}
        onClose={() => setUnpublishOpen(false)}
        onUnpublish={unpublish}
        finalFocus={() => unpublishButton.current ?? publishButton.current}
      />
    </main>
  );
}

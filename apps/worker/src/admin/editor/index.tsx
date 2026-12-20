import { useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { ChevronLeft, ExternalLink, X } from "lucide-react";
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
import { draftKey, loadDraft, type Draft } from "./posts";
import { useDraft } from "./use-draft";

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
export function Editor({ postId, beforeLeave }: { postId?: string; beforeLeave: LeaveGuard }) {
  const { data, error, refetch } = useQuery({
    queryKey: draftKey(postId),
    queryFn: () => loadDraft(postId!),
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
  return <DraftEditor key={postId} initial={data} beforeLeave={beforeLeave} />;
}

function DraftEditor({ initial, beforeLeave }: { initial?: Draft; beforeLeave: LeaveGuard }) {
  const [initialDraft] = useState(initial);
  const [title, setTitle] = useState(
    initialDraft?.title === "(Untitled)" ? "" : (initialDraft?.title ?? ""),
  );
  const [preview, setPreview] = useState<string | null>(null);
  const [openingPreview, setOpeningPreview] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const api = useRef<KoenigAPI | null>(null);
  const initialized = useRef(false);
  const titleInput = useRef<HTMLTextAreaElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const draft = useDraft(initialDraft, title);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  useEffect(() => {
    beforeLeave.current = () => draftRef.current.flush();
    return () => {
      beforeLeave.current = null;
    };
  }, [beforeLeave]);

  const registerAPI = useCallback((instance: KoenigAPI | null) => {
    api.current = instance;
    if (!instance || initialized.current) return;
    initialized.current = true;
    draftRef.current.initializeBody(instance.serialize());
    setReady(true);
  }, []);
  const onBodyChange = useCallback((lexical: string) => {
    if (initialized.current) draftRef.current.stageBody(lexical);
  }, []);
  const focusTitle = useCallback(() => titleInput.current?.focus(), []);
  const failEditor = useCallback(() => setFailed(true), []);

  function save() {
    if (ready && !failed) void draft.flush().catch(() => {});
  }

  async function openPreview() {
    setOpeningPreview(true);
    try {
      const post = await draft.flush();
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
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      if (ready && !failed) void draftRef.current.flush().catch(() => {});
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ready, failed]);

  const saveMessage =
    draft.saveError instanceof AdminError && draft.saveError.status === 409
      ? "Saving failed! Someone else is editing this post."
      : draft.saveError?.message;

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
                if (
                  event.ctrlKey ||
                  event.metaKey ||
                  event.shiftKey ||
                  event.altKey ||
                  !ready ||
                  failed
                )
                  return;
                event.preventDefault();
                void draft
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
              {draft.saving ? "Saving…" : draft.hasSaved ? "Draft" : "New post"}
            </span>
          </div>
          <div data-testid="editor-header-actions">
            <Button
              ref={previewButton}
              type="button"
              disabled={!ready || failed || openingPreview}
              onClick={() => void openPreview()}
              className="rounded-md px-3 py-2 text-sm font-semibold hover:bg-gray-100 disabled:opacity-50"
            >
              Preview
            </Button>
          </div>
        </header>
        {saveMessage && (
          <p
            role="alert"
            data-testid="editor-save-error"
            className="mx-auto max-w-[740px] bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {saveMessage}{" "}
            <Button type="button" className="underline" onClick={save}>
              Retry
            </Button>
          </p>
        )}
        <div className="mx-auto mt-12 max-w-[788px] px-6 pb-28 sm:mt-16">
          <textarea
            ref={titleInput}
            data-testid="editor-title-input"
            aria-label="Post title"
            placeholder="Post title"
            value={title}
            autoFocus={!initialDraft}
            readOnly={failed}
            rows={1}
            onChange={(event) => {
              setTitle(event.target.value);
              draft.stageTitle(event.target.value);
            }}
            onBlur={save}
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
                lexical={initialDraft?.lexical ?? null}
                readOnly={failed}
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
    </main>
  );
}

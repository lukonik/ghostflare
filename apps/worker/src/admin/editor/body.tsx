import {
  KoenigComposer,
  KoenigEditor,
  SelectionWordCountPlugin,
  WordCountPlugin,
  type KoenigAPI,
} from "@tryghost/koenig-lexical";
import "@tryghost/koenig-lexical/style.css";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
} from "react";
import { serializeBody, type EditorialType, type PostVisibility } from "./content";
import {
  fileUploader,
  mediaMetadataTimeout,
  StartUpload,
  videoMetadataError,
  type PendingUpload,
  type UploadLabel,
} from "./upload";

interface VideoPreparation {
  card: Element | null;
  finish: (abandon?: boolean) => void;
}

export function Body({
  type,
  visibility,
  lexical,
  readOnly,
  startUpload,
  onChange,
  onError,
  focusTitle,
  registerAPI,
  onWordCount,
  onSelectionWordCount,
}: {
  type: EditorialType;
  visibility: PostVisibility;
  lexical: string | null;
  readOnly: boolean;
  startUpload: (label: UploadLabel) => PendingUpload;
  onChange: (lexical: string, sources: Set<string>) => void;
  onError: (error: Error) => void;
  focusTitle: () => void;
  registerAPI: (api: KoenigAPI | null) => void;
  onWordCount?: (count: number) => void;
  onSelectionWordCount?: (count: number | null) => void;
}) {
  const preparingVideos = useRef(new Map<File, VideoPreparation>());
  const abandonedVideos = useRef(new WeakSet<File>());
  const uploadedVideos = useRef(new Set<string>());
  const [videoError, setVideoError] = useState("");
  useEffect(() => {
    const pending = preparingVideos.current;
    return () => {
      for (const preparation of pending.values()) preparation.finish(true);
    };
  }, []);

  // Koenig reads metadata and seeks a thumbnail frame before invoking upload.
  function guardVideoSelection(
    event: ChangeEvent<HTMLDivElement> | DragEvent<HTMLDivElement> | ClipboardEvent<HTMLDivElement>,
  ) {
    const { target, currentTarget } = event;
    if (readOnly || !(target instanceof Element)) return;
    const card = target.closest('[data-kg-card="video"]');
    if ("dataTransfer" in event || "clipboardData" in event) {
      const files = "dataTransfer" in event ? event.dataTransfer.files : event.clipboardData.files;
      if ("dataTransfer" in event && target.closest('[data-testid="media-placeholder"]')) {
        if (files[0] && card?.querySelector('input[accept*="video/"]')) {
          prepareVideo(currentTarget, card, files[0]);
        }
        return;
      }
      if (
        !target.closest('[contenteditable="true"]') ||
        target.closest('[contenteditable="false"]')
      )
        return;
      for (const file of files) {
        if (fileUploader.fileTypes.video.mimeTypes.includes(file.type))
          prepareVideo(currentTarget, null, file);
      }
      return;
    }
    if (
      card &&
      target instanceof HTMLInputElement &&
      target.type === "file" &&
      target.name === "image-input" &&
      target.accept.includes("video/") &&
      target.files?.[0]
    ) {
      prepareVideo(currentTarget, card, target.files[0]);
    }
  }

  function prepareVideo(editor: Element, card: Element | null, file: File) {
    setVideoError("");
    const pending = startUpload("video");
    for (const preparation of preparingVideos.current.values()) {
      if (card && preparation.card === card) preparation.finish(true);
    }
    const selector = '[data-kg-card="video"]';
    const existing = card ? null : new Set(editor.querySelectorAll(selector));
    const observer = new MutationObserver((changes) => {
      // Koenig creates a card per accepted clipboard or drop file, in order.
      if (!preparation.card) {
        const claimed = new Set(Array.from(preparingVideos.current.values(), (p) => p.card));
        preparation.card =
          Array.from(editor.querySelectorAll(selector)).find(
            (node) => !existing?.has(node) && !claimed.has(node),
          ) ?? null;
      }
      const current = preparation.card;
      if (!current) return;
      if (!editor.contains(current)) return finish(true);
      // A drag retry remounts the old button with its errors. Only a fresh
      // error inserted into the button signals that frame extraction failed.
      for (const change of changes) {
        if (!current.contains(change.target)) continue;
        for (const node of change.addedNodes) {
          if (node instanceof Element && node.matches('[data-testid="media-placeholder-errors"]'))
            return finish(true);
        }
      }
    });
    const timeout = window.setTimeout(() => {
      finish(true);
      setVideoError(videoMetadataError);
    }, mediaMetadataTimeout);
    const finish = (abandon = false) => {
      observer.disconnect();
      window.clearTimeout(timeout);
      preparingVideos.current.delete(file);
      if (abandon) abandonedVideos.current.add(file);
      pending.done();
    };
    const preparation = { card, finish };
    preparingVideos.current.set(file, preparation);
    observer.observe(editor, { childList: true, subtree: true });
  }

  const startCardUpload = useCallback(
    (label: UploadLabel, file: File) => {
      if (label === "video" && abandonedVideos.current.has(file)) return null;
      const upload = startUpload(label);
      if (label === "video") preparingVideos.current.get(file)?.finish();
      return {
        setSource(src: string, onTimeout: () => void) {
          if (label === "video") uploadedVideos.current.add(src);
          upload.stage(src, onTimeout);
        },
        done: upload.done,
      };
    },
    [startUpload],
  );

  return (
    <div
      className="koenig-react-editor koenig-lexical"
      data-testid="editor-body"
      onChangeCapture={guardVideoSelection}
      onDropCapture={guardVideoSelection}
      onPasteCapture={guardVideoSelection}
    >
      {videoError && <p role="alert">{videoError}</p>}
      <StartUpload.Provider value={startCardUpload}>
        <KoenigComposer
          cardConfig={{
            siteUrl: location.origin,
            snippets: [],
            feature: { paywallImprovements: true },
            post: { visibility },
          }}
          fileUploader={fileUploader}
          initialEditorState={lexical ?? undefined}
          onError={onError}
        >
          <KoenigEditor
            cursorDidExitAtTop={focusTitle}
            isSnippetsEnabled={false}
            onChange={(state) => {
              const { lexical, sources } = serializeBody(state, uploadedVideos.current);
              onChange(lexical, sources);
            }}
            placeholderText={`Begin writing your ${type}...`}
            readOnly={readOnly}
            registerAPI={registerAPI}
          />
          {onWordCount && <WordCountPlugin onChange={onWordCount} />}
          {onSelectionWordCount && <SelectionWordCountPlugin onChange={onSelectionWordCount} />}
        </KoenigComposer>
      </StartUpload.Provider>
    </div>
  );
}

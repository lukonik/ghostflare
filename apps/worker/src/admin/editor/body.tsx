import {
  KoenigComposer,
  KoenigEditor,
  SelectionWordCountPlugin,
  WordCountPlugin,
  type KoenigAPI,
  type SerializedBody,
} from "@tryghost/koenig-lexical";
import "@tryghost/koenig-lexical/style.css";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { EditorialType } from "./content";
import type { PendingImage } from "./use-draft";

const StartImage = createContext<(() => PendingImage) | null>(null);

const disabledFileType = { mimeTypes: [] };
const fileUploader = {
  fileTypes: {
    audio: disabledFileType,
    file: disabledFileType,
    image: {
      mimeTypes: ["image/png", "image/jpeg", "image/gif", "image/webp"],
      extensions: ["png", "jpg", "jpeg", "gif", "webp"],
    },
    mediaThumbnail: disabledFileType,
    video: disabledFileType,
  },
  useFileUpload(type: string) {
    const startImage = useContext(StartImage);
    const active = useRef<PendingImage | null>(null);
    // A card can be removed while its request is still in flight.
    useEffect(() => () => active.current?.done(), []);
    const [isLoading, setLoading] = useState(false);
    const [errors, setErrors] = useState<{ fileName: string; message: string }[]>([]);
    const upload = useCallback(
      async (files: FileList | File[]) => {
        const file = files[0];
        if (type !== "image" || !file || files.length !== 1 || !startImage) return null;
        active.current?.done();
        const pending = startImage();
        active.current = pending;
        setLoading(true);
        setErrors([]);
        let message = "Could not upload the image. Please try again.";
        try {
          const body = new FormData();
          body.append("file", file);
          const response = await fetch("/ghost/api/admin/images/upload/", {
            method: "POST",
            body,
            redirect: "error",
          });
          const result = await response.json();
          const url = result?.images?.[0]?.url;
          if (!response.ok || typeof url !== "string") {
            message =
              response.status === 415
                ? "Request contains an unknown or unsupported file type."
                : result?.errors?.[0]?.message || message;
          } else {
            pending.src = url;
            return [{ url, fileName: file.name }];
          }
        } catch {
          // A failed transport leaves the same card ready for a retry.
        } finally {
          setLoading(false);
        }
        pending.done();
        setErrors([{ fileName: file.name, message }]);
        return null;
      },
      [type, startImage],
    );
    return {
      isLoading,
      upload,
      progress: isLoading ? 0 : 100,
      errors,
      filesNumber: isLoading ? 1 : 0,
    };
  },
};

// Koenig creates a provisional node before the upload and keeps its retry UI
// on failure. Only committed URLs belong in a saved draft.
function serializeBody(state: SerializedBody) {
  const children = state.root.children.filter((node) => node.type !== "image" || !!node.src);
  return {
    lexical: JSON.stringify({ ...state, root: { ...state.root, children } }),
    sources: new Set(
      children.flatMap((node) => (node.type === "image" && node.src ? [node.src] : [])),
    ),
  };
}
export function Body({
  type,
  lexical,
  readOnly,
  startImage,
  onChange,
  onError,
  focusTitle,
  registerAPI,
  onWordCount,
  onSelectionWordCount,
}: {
  type: EditorialType;
  lexical: string | null;
  readOnly: boolean;
  startImage: () => PendingImage;
  onChange: (lexical: string, sources: Set<string>) => void;
  onError: (error: Error) => void;
  focusTitle: () => void;
  registerAPI: (api: KoenigAPI | null) => void;
  onWordCount?: (count: number) => void;
  onSelectionWordCount?: (count: number | null) => void;
}) {
  return (
    <div className="koenig-react-editor koenig-lexical" data-testid="editor-body">
      <StartImage.Provider value={startImage}>
        <KoenigComposer
          cardConfig={{ siteUrl: location.origin, snippets: [] }}
          fileUploader={fileUploader}
          initialEditorState={lexical ?? undefined}
          onError={onError}
        >
          <KoenigEditor
            cursorDidExitAtTop={focusTitle}
            isSnippetsEnabled={false}
            onChange={(state) => {
              const { lexical, sources } = serializeBody(state);
              onChange(lexical, sources);
            }}
            placeholderText={`Begin writing your ${type}...`}
            readOnly={readOnly}
            registerAPI={registerAPI}
          />
          {onWordCount && <WordCountPlugin onChange={onWordCount} />}
          {onSelectionWordCount && <SelectionWordCountPlugin onChange={onSelectionWordCount} />}
        </KoenigComposer>
      </StartImage.Provider>
    </div>
  );
}

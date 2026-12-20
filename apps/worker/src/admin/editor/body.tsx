import { KoenigComposer, KoenigEditor, type KoenigAPI } from "@tryghost/koenig-lexical";
import "@tryghost/koenig-lexical/style.css";

const disabledFileType = { mimeTypes: [] };
const fileUploader = {
  fileTypes: {
    audio: disabledFileType,
    file: disabledFileType,
    image: disabledFileType,
    mediaThumbnail: disabledFileType,
    video: disabledFileType,
  },
  useFileUpload() {
    return {
      isLoading: false,
      async upload() {
        return null;
      },
      progress: 0,
      errors: [],
      filesNumber: 0,
    };
  },
};

export function Body({
  lexical,
  readOnly,
  onChange,
  onError,
  focusTitle,
  registerAPI,
}: {
  lexical: string | null;
  readOnly: boolean;
  onChange: (lexical: string) => void;
  onError: (error: Error) => void;
  focusTitle: () => void;
  registerAPI: (api: KoenigAPI | null) => void;
}) {
  return (
    <div className="koenig-react-editor koenig-lexical" data-testid="editor-body">
      <KoenigComposer
        cardConfig={{ siteUrl: location.origin, snippets: [] }}
        fileUploader={fileUploader}
        initialEditorState={lexical ?? undefined}
        onError={onError}
      >
        <KoenigEditor
          cursorDidExitAtTop={focusTitle}
          isSnippetsEnabled={false}
          onChange={(state) => onChange(JSON.stringify(state))}
          placeholderText="Begin writing your post..."
          readOnly={readOnly}
          registerAPI={registerAPI}
        />
      </KoenigComposer>
    </div>
  );
}

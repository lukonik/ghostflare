declare module "@tryghost/koenig-lexical" {
  import type { ComponentType, ReactNode } from "react";

  export interface KoenigAPI {
    serialize: () => string;
    editorIsEmpty: () => boolean;
    insertParagraphAtTop: (options: { focus: boolean }) => void;
    focusEditor: (options?: { position: "top" | "bottom" }) => void;
  }

  export const KoenigComposer: ComponentType<{
    cardConfig: {
      siteUrl: string;
      snippets: [];
      feature?: { paywallImprovements: boolean };
      post?: { visibility: import("./content").PostVisibility };
      visibilitySettings: "web only" | "web and email";
      stripeEnabled: boolean;
    };
    children: ReactNode;
    fileUploader: {
      fileTypes: Record<string, { mimeTypes: string[]; extensions?: string[] }>;
      useFileUpload: (type: string) => {
        isLoading: boolean;
        upload: (
          files: FileList | File[],
          options?: { formData?: Record<string, string | Blob> },
        ) => Promise<{ url: string; fileName: string }[] | null>;
        progress: number;
        errors: { fileName: string; message: string }[];
        filesNumber: number;
      };
    };
    initialEditorState?: string;
    onError: (error: Error) => void;
  }>;

  export interface SerializedBody {
    root: {
      children: Array<{
        type: string;
        src?: string;
        thumbnailSrc?: string;
        customThumbnailSrc?: string;
      }>;
    };
  }

  export const WordCountPlugin: ComponentType<{ onChange: (count: number) => void }>;
  export const SelectionWordCountPlugin: ComponentType<{
    onChange: (count: number | null) => void;
  }>;

  export const KoenigEditor: ComponentType<{
    children?: ReactNode;
    cursorDidExitAtTop: () => void;
    isSnippetsEnabled: boolean;
    onChange: (state: SerializedBody) => void;
    placeholderText: string;
    readOnly: boolean;
    registerAPI: (api: KoenigAPI | null) => void;
  }>;
}

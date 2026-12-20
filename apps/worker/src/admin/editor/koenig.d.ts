declare module "@tryghost/koenig-lexical" {
  import type { ComponentType, ReactNode } from "react";

  export interface KoenigAPI {
    serialize: () => string;
    focusEditor: (options?: { position: "top" | "bottom" }) => void;
  }

  export const KoenigComposer: ComponentType<{
    cardConfig: { siteUrl: string; snippets: [] };
    children: ReactNode;
    fileUploader: {
      fileTypes: Record<string, { mimeTypes: string[] }>;
      useFileUpload: () => {
        isLoading: boolean;
        upload: () => Promise<null>;
        progress: number;
        errors: string[];
        filesNumber: number;
      };
    };
    initialEditorState?: string;
    onError: (error: Error) => void;
  }>;

  export const KoenigEditor: ComponentType<{
    children?: ReactNode;
    cursorDidExitAtTop: () => void;
    isSnippetsEnabled: boolean;
    onChange: (state: unknown) => void;
    placeholderText: string;
    readOnly: boolean;
    registerAPI: (api: KoenigAPI | null) => void;
  }>;
}

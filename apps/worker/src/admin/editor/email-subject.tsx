import { useId } from "react";
import { subjectTooLong } from "./use-draft";

export interface SubjectEditor {
  value: string | null;
  fallback: string;
  invalid: boolean;
  preparationError?: string;
  saveError?: string;
  pending: boolean;
  change: (value: string) => void;
  commit: () => void;
}

export function EmailSubject({ editor }: { editor: SubjectEditor }) {
  const description = useId();
  const title = Array.from(editor.fallback);
  const error = editor.invalid
    ? subjectTooLong
    : editor.preparationError
      ? undefined
      : editor.saveError;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <input
        aria-label="Email subject"
        aria-invalid={!!error}
        aria-describedby={error ? description : undefined}
        data-testid="post-preview-email-subject"
        className="h-7 min-w-0 rounded-lg border border-black/15 px-3 text-[13px] selection:bg-black/10 selection:text-current focus:border-black/40 focus:outline-2 focus:outline-solid focus:outline-black/10 aria-invalid:border-[#ff4040]"
        placeholder={title.length > 37 ? title.slice(0, 37).join("") + "..." : editor.fallback}
        value={editor.value ?? editor.fallback}
        onChange={(event) => editor.change(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        onBlur={() => {
          if (!editor.invalid) editor.commit();
        }}
      />
      {error && (
        <p role="alert" id={description} className="text-[13px] leading-[18px] text-[#f33]">
          {error}
        </p>
      )}
    </div>
  );
}

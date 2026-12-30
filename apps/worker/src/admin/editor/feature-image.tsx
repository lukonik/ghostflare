import { Plus } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { isUploadedImage } from "../../media/path";

interface FeatureImageProps {
  image: string | null;
  alt: string | null;
  faded: boolean;
  disabled: boolean;
  onChoose: (file: File, signal: AbortSignal) => Promise<void>;
  onAlt: (value: string) => void;
  onBlur?: () => void;
}

export function FeatureImage({
  image,
  alt,
  faded,
  disabled,
  onChoose,
  onAlt,
  onBlur,
}: FeatureImageProps) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    if (disabled) setBusy(false);
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [disabled]);

  async function choose(file: File) {
    if (active.current || disabled) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError(false);
    try {
      await onChoose(file, controller.signal);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  if (!image)
    return (
      <div
        data-testid="editor-feature-image"
        className="mb-4 flex min-h-14 items-center gap-3 text-sm text-gray-500"
      >
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-sm hover:text-black focus-within:outline-2">
          <Plus aria-hidden size={16} />
          Add feature image
          <input
            className="sr-only"
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            disabled={disabled || busy}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void choose(file);
            }}
          />
        </label>
        {error && (
          <span role="alert" className="text-red-600">
            Couldn’t upload the feature image.
          </span>
        )}
      </div>
    );
  if (!isUploadedImage(image, location.origin)) return null;
  return (
    <div data-testid="editor-feature-image" className="mb-8">
      <img src={image} alt={alt ?? ""} className={`w-full ${faded ? "opacity-50" : ""}`} />
      <div className="mt-2 flex min-h-6 items-center justify-end gap-2 text-gray-500">
        {editing && (
          <input
            aria-label="Alt text for feature image"
            className={`min-w-0 flex-1 text-sm leading-6 outline-hidden placeholder:text-gray-500 focus-visible:shadow-[inset_0_-1px_currentColor] ${faded ? "opacity-50 focus:opacity-100" : ""}`}
            maxLength={191}
            placeholder="Add alt text to the feature image"
            type="text"
            autoFocus
            disabled={disabled}
            value={alt ?? ""}
            onChange={(event) => onAlt(event.currentTarget.value)}
            onBlur={onBlur}
          />
        )}
        <button
          type="button"
          aria-label="Toggle between editing alt text and caption"
          aria-pressed={editing}
          disabled={disabled}
          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium tracking-wide ${editing ? "border-black bg-black text-white" : "border-gray-300"}`}
          onClick={() => setEditing(!editing)}
        >
          Alt
        </button>
      </div>
    </div>
  );
}

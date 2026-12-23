import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/react/select";
import { Check, ChevronDown, RefreshCw, TriangleAlert, X } from "lucide-react";
import { useEffect } from "react";

const visibility = [
  { value: "public", label: "Public", hint: "Anyone can visit and read the website" },
  { value: "private", label: "Private", hint: "Access code required" },
] as const;

function RegenerationError({ onDismiss }: { onDismiss: () => void }) {
  useEffect(() => {
    const id = window.setTimeout(onDismiss, 4000);
    return () => window.clearTimeout(id);
  }, [onDismiss]);

  return (
    <div className="fixed bottom-4 left-4 z-50 w-[290px] max-w-[calc(100vw-2rem)] rounded-lg border border-[#e2e4e6] bg-white p-4 shadow-lg">
      <div className="flex items-start gap-3 text-sm leading-tight font-semibold" role="alert">
        <TriangleAlert className="shrink-0 text-red-500" size={16} aria-hidden />
        <span>Could not regenerate access code</span>
      </div>
      <Button
        aria-label="Dismiss notification"
        className="absolute -top-2 -left-2 grid size-5 place-items-center rounded-full border border-[#e2e4e6] bg-white hover:bg-gray-100 focus-visible:outline-2"
        onClick={onDismiss}
        type="button"
      >
        <X size={12} aria-hidden />
      </Button>
    </div>
  );
}

export function PublicationPrivacyFields({
  isPrivate,
  code,
  codeError,
  feedUrl,
  disabled,
  regenerationError,
  onDismissRegenerationError,
  onVisibilityChange,
  onCodeChange,
  onRegenerate,
}: {
  isPrivate: boolean;
  code: string;
  codeError: string;
  feedUrl?: string;
  disabled: boolean;
  regenerationError: boolean;
  onDismissRegenerationError: () => void;
  onVisibilityChange: (privateSite: boolean) => void;
  onCodeChange: (code: string) => void;
  onRegenerate: () => void;
}) {
  return (
    <div className="mt-4 grid gap-4 border-b border-[#e2e4e6] pb-4">
      <div className="grid gap-4 sm:grid-cols-2 sm:items-center sm:gap-x-[50px]">
        <span id="site-visibility-label" className="text-[13px]">
          Who should be able to browse your site?
        </span>
        <Select
          value={isPrivate ? "private" : "public"}
          items={[...visibility]}
          onValueChange={(value) => value && onVisibilityChange(value === "private")}
        >
          <SelectTrigger
            aria-labelledby="site-visibility-label"
            data-testid="site-visibility-select"
            className="publication-input flex items-center justify-between gap-2 text-[13px]!"
            disabled={disabled}
          >
            <SelectValue />
            <ChevronDown className="text-[#888e92]" size={14} aria-hidden />
          </SelectTrigger>
          <SelectContent className="z-50 w-(--anchor-width) rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
            {visibility.map(({ value, label, hint }) => (
              <SelectItem
                key={value}
                value={value}
                label={label}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-md p-2 focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-gray-500 data-highlighted:bg-[#f4f5f5]"
              >
                <span>
                  <span className="block text-[13px]">{label}</span>
                  <span className="block text-xs text-[#626d79]">{hint}</span>
                </span>
                <SelectItemIndicator>
                  <Check size={14} aria-hidden />
                </SelectItemIndicator>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {isPrivate && (
        <div className="grid gap-4 sm:grid-cols-2 sm:gap-x-[50px]">
          <label className="text-[13px] sm:pt-3" htmlFor="site-access-code">
            What access code should visitors use?
          </label>
          <div>
            <div className="relative">
              <Input
                aria-invalid={Boolean(codeError) || undefined}
                aria-describedby={codeError ? "site-access-error" : undefined}
                aria-label="Access code"
                autoComplete="off"
                className="publication-input pr-9! text-[13px]!"
                data-testid="site-access-code"
                disabled={disabled}
                id="site-access-code"
                onValueChange={onCodeChange}
                placeholder="Enter access code"
                value={code}
              />
              <Button
                aria-label="Regenerate access code"
                className="absolute inset-y-0 right-0.5 my-0.5 grid w-8 place-items-center rounded-md hover:bg-black/5 focus-visible:outline-2 disabled:opacity-55"
                data-testid="regenerate-access-code"
                disabled={disabled}
                onClick={onRegenerate}
                type="button"
              >
                <RefreshCw className="text-[#888e92]" size={14} aria-hidden />
              </Button>
            </div>
            {codeError && (
              <p id="site-access-error" role="alert" className="mt-2 text-sm text-red-700">
                {codeError}
              </p>
            )}
            {feedUrl && (
              <p className="mt-0.5 text-xs text-[#626d79]">
                A{" "}
                <a
                  className="text-[#15171a] underline underline-offset-3"
                  href={feedUrl}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  private RSS feed
                </a>{" "}
                is available
              </p>
            )}
          </div>
        </div>
      )}
      {regenerationError && <RegenerationError onDismiss={onDismissRegenerationError} />}
    </div>
  );
}

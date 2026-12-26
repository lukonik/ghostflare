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
import { DefaultAccessTiers } from "./default-access-tiers";

const visibility = [
  { value: "public", label: "Public", hint: "Anyone can visit and read the website" },
  { value: "private", label: "Private", hint: "Access code required" },
] as const;

const subscriptions = [
  { value: "all", label: "Public", hint: "Anyone can sign up and log in" },
  {
    value: "paid",
    label: "Paid-members only",
    hint: "A paid Stripe subscription is required to sign up",
  },
  {
    value: "invite",
    label: "Invite-only",
    hint: "People can sign in but won't be able to sign up",
  },
  { value: "none", label: "Nobody", hint: "Disable all member features, including newsletters" },
] as const;

const postAudiences = [
  { value: "public", label: "Public", hint: "All site visitors to your site, no login required" },
  { value: "members", label: "Members only", hint: "All logged-in members" },
  {
    value: "paid",
    label: "Paid-members only",
    hint: "Only logged-in members with an active Stripe subscription",
  },
  { value: "tiers", label: "Specific tiers", hint: "Members with any of the selected tiers" },
] as const;

function AccessSelect({
  question,
  testId,
  selected,
  options,
  onChange,
  disabled,
}: {
  question: string;
  testId: string;
  selected: string;
  options: readonly { value: string; label: string; hint: string }[];
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 sm:items-center sm:gap-x-[50px]">
      <span id={testId + "-label"} className="text-[13px]">
        {question}
      </span>
      <Select
        value={selected}
        items={[...options]}
        onValueChange={(value) => value && onChange(value)}
      >
        <SelectTrigger
          id={testId}
          aria-labelledby={testId + "-label"}
          data-testid={testId}
          className="publication-input flex items-center justify-between gap-2 text-[13px]!"
          disabled={disabled}
        >
          <SelectValue>
            {options.find(({ value }) => value === selected)?.label ?? "Select..."}
          </SelectValue>
          <ChevronDown className="text-[#888e92]" size={14} aria-hidden />
        </SelectTrigger>
        <SelectContent className="z-50 min-w-(--anchor-width) max-w-[calc(100vw-24px)] rounded-lg border border-black/5 bg-white p-1 shadow-md">
          {options.map(({ value, label, hint }) => (
            <SelectItem
              key={value}
              value={value}
              label={label}
              className="relative flex cursor-pointer items-center rounded-md py-1.5 pr-9 pl-2 outline-none data-highlighted:bg-[#f7f7f8] forced-colors:focus-visible:outline-1 max-sm:pr-3 max-sm:aria-selected:pr-7"
            >
              <span>
                <span className="block text-[13px]">{label}</span>
                <span className="block text-xs leading-[18px] text-[#888e92] max-sm:tracking-[-0.15px]">
                  {hint}
                </span>
              </span>
              <SelectItemIndicator className="absolute right-2">
                <Check size={14} aria-hidden />
              </SelectItemIndicator>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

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
  subscriptionAccess,
  onSubscriptionChange,
  postAccess,
  onPostAccessChange,
  postTiers,
  onPostTiersChange,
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
  subscriptionAccess: string;
  onSubscriptionChange: (value: string) => void;
  postAccess: string;
  onPostAccessChange: (value: string) => void;
  postTiers: string;
  onPostTiersChange: (value: string) => void;
  onCodeChange: (code: string) => void;
  onRegenerate: () => void;
}) {
  return (
    <div className="mt-4 grid gap-4 border-b border-[#e2e4e6] pb-4">
      <AccessSelect
        question="Who should be able to browse your site?"
        testId="site-visibility-select"
        selected={isPrivate ? "private" : "public"}
        options={visibility}
        onChange={(value) => onVisibilityChange(value === "private")}
        disabled={disabled}
      />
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
      <hr className="border-[#e2e4e6]" />
      <AccessSelect
        question="Who should be able to subscribe to your site?"
        testId="subscription-access-select"
        selected={subscriptionAccess}
        options={subscriptions}
        onChange={onSubscriptionChange}
        disabled={disabled}
      />
      <hr className="border-[#e2e4e6]" />
      <AccessSelect
        question="Who should have access to new posts?"
        testId="default-post-access-select"
        selected={postAccess}
        options={postAudiences}
        onChange={onPostAccessChange}
        disabled={disabled}
      />
      {!postAudiences.some(({ value }) => value === postAccess) && (
        <p role="alert" className="text-[13px] text-red-700">
          The saved post access is invalid. Choose an audience for new posts.
        </p>
      )}
      {postAccess === "tiers" && (
        <DefaultAccessTiers value={postTiers} onChange={onPostTiersChange} disabled={disabled} />
      )}
      {regenerationError && <RegenerationError onDismiss={onDismissRegenerationError} />}
    </div>
  );
}

import { useMutation } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/react/popover";
import { CircleCheck, Send, TriangleAlert, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import isEmail from "validator/es/lib/isEmail";
import { adminRequest, AdminError } from "../api";
import type { Tier } from "../tiers/api";
import { emailPreviewParams, type PreviewAudience } from "./newsletter";

export function SendTestEmail({
  postId,
  defaultAddress,
  deliveryEnabled,
  newsletter,
  audience,
  tier,
  disabled,
}: {
  postId: string;
  defaultAddress: string;
  deliveryEnabled: boolean;
  newsletter?: string;
  audience: PreviewAudience;
  tier?: Tier;
  disabled: boolean;
}) {
  const id = useId();
  const submitting = useRef(false);
  const [address, setAddress] = useState(defaultAddress);
  const [notice, setNotice] = useState<{ message: string; error: boolean }>();
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(undefined), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const send = useMutation({
    // A test is a new delivery each time. Never queue or replay a submission.
    retry: false,
    networkMode: "always",
    gcTime: 0,
    mutationFn: ({ recipient, slug }: { recipient: string; slug: string }) =>
      adminRequest("email_previews/posts/" + encodeURIComponent(postId) + "/", "POST", {
        emails: [recipient],
        ...emailPreviewParams(slug, audience, tier?.slug),
      }),
    onSuccess: (_, { recipient }) =>
      setNotice({ message: "Test email sent to " + recipient, error: false }),
    onError: (error) =>
      setNotice({
        message:
          error instanceof AdminError
            ? error.context || error.message
            : "Could not send test email.",
        error: true,
      }),
    onSettled: () => {
      submitting.current = false;
    },
  });
  const unavailable = disabled || !newsletter;
  const label = tier ? tier.name + " tier member" : audience + " member";
  return (
    <>
      <Popover>
        <PopoverTrigger
          type="button"
          disabled={unavailable}
          className="inline-flex h-7 shrink-0 items-center gap-2 rounded-full border border-black/10 bg-white px-3 text-sm font-medium shadow-xs hover:bg-gray-50 focus-visible:outline-1 focus-visible:outline-solid focus-visible:outline-black/40 aria-expanded:bg-gray-50 disabled:opacity-50"
        >
          <Send aria-hidden size={14} />
          Test
        </PopoverTrigger>
        <PopoverContent
          align="end"
          aria-label="Test newsletter"
          className="z-50 w-80 max-w-[calc(100vw-1rem)] rounded-xl border border-black/5 bg-white p-5"
          style={{ boxShadow: "0 1px 4px #0001, 0 12px 32px #0001" }}
        >
          <form
            className="flex flex-col gap-3 text-sm leading-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (unavailable || submitting.current) return;
              const recipient = address.trim();
              if (!isEmail(recipient)) {
                setNotice({ message: "Please enter a valid email", error: true });
              } else if (!deliveryEnabled) {
                setNotice({ message: "Please verify your email settings", error: true });
              } else {
                // Block a second submit even before React paints the pending button.
                submitting.current = true;
                setNotice(undefined);
                send.mutate({ recipient, slug: newsletter });
              }
            }}
          >
            <label className="leading-[14px] font-medium" htmlFor={id}>
              Send test email
            </label>
            <input
              id={id}
              data-testid="post-preview-test-email-input"
              className="min-h-8 min-w-0 rounded-lg border border-black/15 px-3 selection:bg-black/10 selection:text-current focus:border-black/40 focus:outline-2 focus:outline-solid focus:outline-black/10"
              type="email"
              placeholder="you@yoursite.com"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
            <p className="font-['Koenig_Inter',sans-serif] text-xs leading-[18px] tracking-[0.1px] text-[#85888b]">
              You’ll receive this as a {label}.
            </p>
            <Button
              className="h-8 rounded-full bg-[#0b0c0d] font-semibold text-white hover:bg-black disabled:bg-[#f7f8f8] disabled:text-[#9da0a2]"
              type="submit"
              disabled={unavailable || send.isPending}
            >
              {send.isPending ? "Sending..." : "Send"}
            </Button>
          </form>
        </PopoverContent>
      </Popover>
      {notice && (
        <div
          role={notice.error ? "alert" : "status"}
          className="fixed bottom-4 left-4 z-50 flex w-[290px] max-w-[calc(100vw-2rem)] items-start gap-2.5 rounded-lg border border-black/5 bg-white p-[15px] text-sm leading-[18px] font-medium sm:bottom-6 sm:left-6"
          style={{ boxShadow: "0 4px 16px #0002" }}
        >
          {notice.error ? (
            <TriangleAlert aria-hidden size={18} className="shrink-0 fill-[#ff5950] text-white" />
          ) : (
            <CircleCheck aria-hidden size={18} className="shrink-0 fill-[#00b779] text-white" />
          )}
          <span className="wrap-anywhere">{notice.message}</span>
          <Button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setNotice(undefined)}
            className="absolute -top-1.5 -left-1.5 grid size-5 place-items-center rounded-full border border-black/10 bg-white"
          >
            <X aria-hidden size={12} />
          </Button>
        </div>
      )}
    </>
  );
}

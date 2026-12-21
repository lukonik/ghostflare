import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { useRef, useState } from "react";
import { adminRequest, getAdmin } from "../api";
import type { Post } from "./content";

type SendingStatus = {
  status: "preparing" | "submitting" | "submitted" | "failed";
  progress: { completed: number; total: number };
  retryable?: boolean;
  error?: string | null;
};

const statusLabels = {
  preparing: "Preparing emails",
  submitting: "Sending emails",
  submitted: "Email submitted",
  failed: "Emails failed to send",
};

const initialStatuses = {
  pending: "preparing",
  submitting: "submitting",
  submitted: "submitted",
  failed: "failed",
} as const;

export const newsletterDeliveryKey = (id: string) => ["admin", "email-sending-status", id];

export function NewsletterDelivery({
  email,
  open,
  onOpenChange,
  canRetry,
  analyticsHref,
  finalFocus,
}: {
  email: NonNullable<Post["email"]>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canRetry: boolean;
  analyticsHref?: string;
  finalFocus: () => HTMLElement | null;
}) {
  const queryClient = useQueryClient();
  const button = useRef<HTMLButtonElement>(null);
  const retryPending = useRef(false);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");
  const endpoint = "emails/" + encodeURIComponent(email.id) + "/";
  const queryKey = newsletterDeliveryKey(email.id);
  const status = useQuery({
    queryKey,
    queryFn: async () => {
      const { email_statuses } = await getAdmin<{
        email_statuses: { id: string; sending: SendingStatus }[];
      }>(endpoint + "status/");
      const emailStatus = email_statuses.find(({ id }) => id === email.id);
      if (!emailStatus) throw new Error("Couldn’t check newsletter delivery.");
      if (emailStatus.sending.status === "failed" && emailStatus.sending.retryable === false) {
        // The original publish response predates the provider's result.
        const { emails } = await getAdmin<{ emails: { error: string | null }[] }>(endpoint);
        return { ...emailStatus.sending, error: emails[0]?.error };
      }
      return emailStatus.sending;
    },
    enabled: !retrying,
    retry: false,
    refetchInterval: ({ state }) =>
      state.status !== "error" &&
      (state.data?.status === "preparing" || state.data?.status === "submitting")
        ? 1500
        : false,
  });
  const phase = status.data?.status ?? initialStatuses[email.status];
  const progress = status.data?.progress;
  const label =
    progress?.total === 0 && phase === "submitted" ? "No eligible recipients" : statusLabels[phase];
  const canRetryEmail =
    canRetry && status.isSuccess && phase === "failed" && status.data.retryable === true;

  async function retryEmail() {
    if (retryPending.current || !canRetryEmail) return;
    retryPending.current = true;
    setRetrying(true);
    setRetryError("");
    try {
      await queryClient.cancelQueries({ queryKey });
      await adminRequest(endpoint + "retry/", "PUT", {});
      queryClient.setQueryData<SendingStatus>(
        queryKey,
        (previous) => previous && { status: "preparing", progress: previous.progress },
      );
    } catch (error) {
      setRetryError(error instanceof Error ? error.message : "Couldn’t retry newsletter delivery.");
    } finally {
      await status.refetch();
      retryPending.current = false;
      setRetrying(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!retryPending.current) onOpenChange(next);
      }}
    >
      <Button
        ref={button}
        type="button"
        onClick={() => onOpenChange(true)}
        aria-haspopup="dialog"
        className="min-w-0 rounded-full bg-gray-100 px-3 py-1.5 text-[13px] font-medium hover:bg-gray-200"
        data-testid="newsletter-delivery"
      >
        {label}
      </Button>
      <DialogContent
        data-testid="publish-flow-complete"
        finalFocus={() => button.current ?? finalFocus()}
        className="fixed inset-0 z-40 overflow-y-auto bg-white text-[#0b0c0d]"
      >
        <header className="absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-4">
          <span className="text-[15px] font-semibold">Publish</span>
          <DialogClose
            type="button"
            disabled={retrying}
            className="rounded-full px-3 py-1.5 text-[13px] font-medium hover:bg-gray-100"
          >
            Close
          </DialogClose>
        </header>
        <div className="mx-auto w-full max-w-[624px] px-6 pt-[max(7rem,18vh)] pb-12">
          <DialogTitle className="mb-4 text-[2.5rem] leading-tight font-bold tracking-tight">
            Newsletter delivery
          </DialogTitle>
          <DialogDescription className="mb-6 text-[15px] wrap-anywhere text-gray-700">
            {email.subject}
          </DialogDescription>
          <div className="rounded-xl border border-gray-200 p-5">
            <div data-testid="email-sending-status-line" role="status">
              <p
                className={`text-[15px] font-semibold ${phase === "failed" ? "text-red-700" : "text-[#008d51]"}`}
              >
                {retrying ? "Retrying newsletter delivery…" : label}
              </p>
              {progress && progress.total > 0 && (
                <p className="mt-1 text-[13px] text-gray-600">
                  {progress.completed.toLocaleString()} of {progress.total.toLocaleString()}{" "}
                  recipients processed.
                </p>
              )}
              {phase === "failed" && status.data?.retryable === false && (
                <p className="mt-2 text-sm text-gray-700">
                  {status.data.error === "Delivery outcome is unknown"
                    ? "Delivery could not be confirmed. Retrying could send duplicates. Check the provider’s records."
                    : "Retry is unavailable. Check that the post is published and the newsletter is active."}
                </p>
              )}
              {canRetryEmail && (
                <p className="mt-2 text-sm text-gray-700">
                  Retry sends only to remaining subscribers.
                </p>
              )}
            </div>
            {status.isError && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                Couldn’t check newsletter delivery.{" "}
                <Button type="button" className="underline" onClick={() => void status.refetch()}>
                  Check again
                </Button>
              </p>
            )}
            {retryError && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                {retryError}
              </p>
            )}
            {(canRetryEmail || retrying) && (
              <Button
                type="button"
                data-testid="retry-email"
                disabled={retrying}
                className="mt-4 rounded-full bg-[#15171a] px-4 py-2 text-sm font-semibold text-white hover:bg-black disabled:opacity-50"
                onClick={() => void retryEmail()}
              >
                Retry sending email
              </Button>
            )}
            {phase === "submitted" && analyticsHref && (
              <a
                href={analyticsHref}
                className="mt-4 inline-flex rounded-full bg-[#15171a] px-4 py-2 text-sm font-semibold text-white hover:bg-black"
              >
                Post analytics
              </a>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

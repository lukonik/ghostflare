import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { ArrowLeft, ArrowRight, Clock, ExternalLink, Send, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Post } from "./posts";

export const publicationKey = ["admin", "last-publication"];

const panel = "m-auto w-[calc(100%-2rem)] max-w-xl rounded-xl bg-white p-6 shadow-xl sm:p-10";
const primary =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-[#15171a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-black disabled:opacity-50";
const secondary =
  "inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-gray-100 disabled:opacity-50";

export function UnpublishDialog({
  open,
  onClose,
  onUnpublish,
  finalFocus,
}: {
  open: boolean;
  onClose: () => void;
  onUnpublish: () => Promise<void>;
  finalFocus: () => HTMLElement | null;
}) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);

  async function confirm() {
    if (pending.current) return;
    pending.current = true;
    setRunning(true);
    setError("");
    try {
      await onUnpublish();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The post could not be unpublished.");
    } finally {
      pending.current = false;
      setRunning(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next || pending.current) return;
        setError("");
        onClose();
      }}
    >
      <DialogBackdrop className="fixed inset-0 bg-black/40" />
      <DialogContent data-testid="update-flow-modal" finalFocus={finalFocus} className={panel}>
        <DialogTitle className="text-3xl font-bold tracking-tight">Unpublish post</DialogTitle>
        <DialogDescription className="my-5 text-gray-700">
          Your post will be removed from your site and saved as a private draft.
        </DialogDescription>
        {error && (
          <p role="alert" className="mb-5 rounded bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <DialogClose type="button" disabled={running} className={secondary}>
            Close
          </DialogClose>
          <Button
            type="button"
            data-testid="publish-revert-to-draft"
            disabled={running}
            className={primary}
            onClick={() => void confirm()}
          >
            {running ? "Unpublishing…" : "Unpublish and revert to private draft →"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function PublishDialog({
  open,
  onClose,
  onPublish,
  finalFocus,
  title,
}: {
  open: boolean;
  onClose: () => void;
  onPublish: () => Promise<void>;
  finalFocus: () => HTMLElement | null;
  title: string;
}) {
  const [reviewing, setReviewing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    if (reviewing) reviewHeading.current?.focus();
    else continueButton.current?.focus();
  }, [open, reviewing]);

  function close() {
    if (pending.current) return;
    setReviewing(false);
    setError("");
    onClose();
  }

  async function confirm() {
    if (pending.current) return;
    pending.current = true;
    setPublishing(true);
    setError("");
    try {
      await onPublish();
      setReviewing(false);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The post could not be published.");
    } finally {
      pending.current = false;
      setPublishing(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <DialogBackdrop className="fixed inset-0 bg-black/40" />
      <DialogContent data-testid="publish-flow-modal" finalFocus={finalFocus} className={panel}>
        <div className="mb-6 flex items-start justify-between gap-2">
          <DialogTitle className="text-3xl font-bold tracking-tight sm:text-4xl">
            <span className="block text-emerald-700">Ready, set, publish.</span>
            Share it with the world.
          </DialogTitle>
          <DialogClose
            type="button"
            aria-label="Close publishing"
            disabled={publishing}
            className="rounded p-1 hover:bg-gray-100"
          >
            <X size={20} aria-hidden />
          </DialogClose>
        </div>
        {reviewing ? (
          <div data-testid="publish-flow-confirm">
            <h3 ref={reviewHeading} tabIndex={-1} className="sr-only">
              Final review
            </h3>
            <p className="mb-6 text-gray-700">
              Your post <strong>{title || "(Untitled)"}</strong> will be published on your site.
            </p>
            {error && (
              <p
                role="alert"
                data-testid="publish-confirm-error"
                className="mb-5 rounded bg-red-50 p-3 text-sm text-red-700"
              >
                {error}
              </p>
            )}
            <div className="flex flex-wrap justify-between gap-2">
              <Button
                type="button"
                data-testid="publish-back-to-settings"
                disabled={publishing}
                className={secondary}
                onClick={() => {
                  setReviewing(false);
                  setError("");
                }}
              >
                <ArrowLeft size={16} aria-hidden /> Back to settings
              </Button>
              <Button
                type="button"
                data-testid="publish-confirm"
                disabled={publishing}
                className={primary}
                onClick={() => void confirm()}
              >
                {publishing ? "Publishing…" : "Publish post, right now"}
              </Button>
            </div>
          </div>
        ) : (
          <div data-testid="publish-flow-options">
            <div className="mb-6 divide-y divide-black/10 border-y border-black/10 text-sm">
              <p
                data-testid="publish-setting-publish-type"
                className="flex items-center gap-3 py-3"
              >
                <Send size={16} aria-hidden /> Publish on site
              </p>
              <p data-testid="publish-setting-publish-at" className="flex items-center gap-3 py-3">
                <Clock size={16} aria-hidden /> Right now
              </p>
            </div>
            <Button
              ref={continueButton}
              type="button"
              data-testid="publish-continue"
              className={primary}
              onClick={() => setReviewing(true)}
            >
              Continue, final review <ArrowRight size={16} aria-hidden />
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function PublishedDialog({
  post,
  onClose,
  finalFocus,
}: {
  post?: Pick<Post, "title" | "url">;
  onClose: () => void;
  finalFocus: () => HTMLElement | null;
}) {
  return (
    <Dialog
      open={Boolean(post)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogBackdrop className="fixed inset-0 bg-black/40" />
      <DialogContent finalFocus={finalFocus} className={panel}>
        <DialogTitle className="text-3xl font-bold tracking-tight">
          Your post is published.
        </DialogTitle>
        <p className="mt-2 text-gray-600">Spread the word!</p>
        <div className="my-6 rounded-lg border border-black/10 p-4">
          <p className="font-semibold">{post?.title}</p>
        </div>
        <div className="flex justify-end gap-2">
          <DialogClose type="button" className={secondary}>
            Close
          </DialogClose>
          <a href={post?.url} target="_blank" rel="noreferrer" className={primary}>
            View post <ExternalLink size={16} aria-hidden />
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}

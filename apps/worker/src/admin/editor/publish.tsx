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
import type { EditorialType, Post } from "./content";

export const publicationKey = (type: EditorialType) => ["admin", "last-publication", type];

const panel = "m-auto w-[calc(100%-2rem)] max-w-xl rounded-xl bg-white p-6 shadow-xl sm:p-10";
const pagePanel =
  " fixed inset-x-0 top-1/2 z-40 max-h-[calc(100dvh-2rem)] -translate-y-1/2 overflow-y-auto";
const primary =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-[#15171a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-black disabled:opacity-50";
const secondary =
  "inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-gray-100 disabled:opacity-50";

export function UnpublishDialog({
  type,
  open,
  onClose,
  onUnpublish,
  finalFocus,
}: {
  type: EditorialType;
  open: boolean;
  onClose: () => void;
  onUnpublish: () => Promise<void>;
  finalFocus: () => HTMLElement | null;
}) {
  const isPage = type === "page";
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
      setError(cause instanceof Error ? cause.message : `The ${type} could not be unpublished.`);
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
      <DialogBackdrop className={`fixed inset-0 bg-black/40 ${isPage ? "z-30" : ""}`} />
      <DialogContent
        data-testid="update-flow-modal"
        finalFocus={finalFocus}
        className={isPage ? panel + pagePanel : panel}
      >
        <DialogTitle className="text-3xl font-bold tracking-tight">
          {isPage ? "Unpublish" : "Unpublish post"}
        </DialogTitle>
        {isPage && (
          <p className="mt-5 text-2xl font-bold" data-testid="update-flow-title">
            This page has been published
          </p>
        )}
        <DialogDescription className="my-5 text-gray-700">
          {isPage
            ? "Your page was published on your site."
            : "Your post will be removed from your site and saved as a private draft."}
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
  type,
  open,
  onClose,
  onPublish,
  finalFocus,
  title,
}: {
  type: EditorialType;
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
      setError(cause instanceof Error ? cause.message : `The ${type} could not be published.`);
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
      <DialogBackdrop className={`fixed inset-0 bg-black/40 ${type === "page" ? "z-30" : ""}`} />
      <DialogContent
        data-testid="publish-flow-modal"
        finalFocus={finalFocus}
        className={type === "page" ? panel + pagePanel : panel}
      >
        <div className="mb-6 flex items-start justify-between gap-2">
          <DialogTitle className="text-3xl font-bold tracking-tight sm:text-4xl">
            <span className="block text-emerald-700">Ready, set, publish.</span>
            Share it with the world.
          </DialogTitle>
          <DialogClose
            type="button"
            aria-label={type === "page" ? "Close" : "Close publishing"}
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
              Your {type} <strong>{title || "(Untitled)"}</strong> will be published on your site.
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
                {publishing ? "Publishing…" : `Publish ${type}, right now`}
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
  type,
  post,
  onClose,
  finalFocus,
}: {
  type: EditorialType;
  post?: Pick<Post, "title" | "url">;
  onClose: () => void;
  finalFocus: () => HTMLElement | null;
}) {
  const isPage = type === "page";
  return (
    <Dialog
      open={Boolean(post)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogBackdrop className={`fixed inset-0 bg-black/40 ${isPage ? "z-30" : ""}`} />
      <DialogContent
        finalFocus={finalFocus}
        className={
          isPage
            ? "fixed inset-x-0 top-6 z-40 mx-auto w-[calc(100%-2rem)] max-w-[540px] rounded-lg bg-white p-6 shadow-xl sm:top-16 sm:p-8"
            : panel
        }
      >
        <DialogTitle
          className={`text-3xl font-bold tracking-tight ${isPage ? "text-emerald-800" : ""}`}
        >
          {isPage ? "Boom! It’s out there." : "Your post is published."}
        </DialogTitle>
        <DialogDescription
          className={isPage ? "text-3xl font-bold tracking-tight" : "mt-2 text-gray-600"}
        >
          {isPage ? "Your page is published." : "Spread the word!"}
        </DialogDescription>
        {type === "page" ? (
          <a
            href={post?.url}
            target="_blank"
            rel="noreferrer"
            className="my-6 block rounded-lg border border-black/10 p-4 font-semibold"
          >
            {post?.title}
          </a>
        ) : (
          <div className="my-6 rounded-lg border border-black/10 p-4">
            <p className="font-semibold">{post?.title}</p>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <DialogClose type="button" className={secondary}>
            Close
          </DialogClose>
          {type === "post" && (
            <a href={post?.url} target="_blank" rel="noreferrer" className={primary}>
              View post <ExternalLink size={16} aria-hidden />
            </a>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

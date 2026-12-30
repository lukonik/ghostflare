import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Clock,
  ExternalLink,
  Link,
  Send,
  UsersRound,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { EditorialType, Post, PostVisibility } from "./content";
import {
  freeSegment,
  paidSegment,
  useRecipientCount,
  type NewsletterOptions,
  type NewsletterSend,
} from "./newsletter";
import {
  audienceSegment,
  defaultAudience,
  NewsletterAudience,
  type Audience,
} from "./newsletter-audience";
import {
  canConfirmWebPostSchedule,
  canScheduleAt,
  schedulePassed,
  type ScheduleClock,
  type ScheduleFieldsValue,
} from "./schedule";
import { ScheduleFields } from "./schedule-fields";

export const publicationKey = (type: EditorialType) => ["admin", "last-publication", type];
export type Publication = Pick<
  Post,
  "title" | "url" | "status" | "published_at" | "html" | "authors"
> & { emailRequested?: boolean };

const panel = "m-auto w-[calc(100%-2rem)] max-w-xl rounded-xl bg-white p-6 shadow-xl sm:p-10";
const pagePanel =
  " fixed inset-x-0 top-1/2 z-40 max-h-[calc(100dvh-2rem)] -translate-y-1/2 overflow-y-auto";
const primary =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-[#15171a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-black disabled:opacity-50";
const secondary =
  "inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-gray-100 disabled:opacity-50";
const fullscreen = "fixed inset-0 z-40 overflow-y-auto bg-white text-[#0b0c0d]";
const flowHeader = "absolute inset-x-0 top-0 flex items-center justify-between gap-2 px-4 py-4";
const flowBody = "mx-auto w-full max-w-[624px] px-6 pt-[max(7rem,18vh)] pb-12";
const flowHeading = "text-[2.5rem] leading-[1.25] font-bold tracking-tight";
const pill =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50";
const mutedPill = `${pill} bg-[#f1f1f1] hover:bg-black/10`;
const outlinePill =
  "inline-flex min-h-8 items-center justify-center rounded-full border border-black/10 px-3 text-[13px] font-medium hover:bg-gray-50 disabled:opacity-50";
const accent = "text-[#008d51]";

export function UnpublishDialog({
  clock,
  type,
  open,
  onClose,
  onUnpublish,
  finalFocus,
  post,
}: {
  clock?: ScheduleClock;
  type: EditorialType;
  open: boolean;
  onClose: () => void;
  onUnpublish: () => Promise<void>;
  finalFocus: () => HTMLElement | null;
  post?: Post;
}) {
  const isPage = type === "page";
  const scheduled = post?.status === "scheduled";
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
      setError(
        cause instanceof Error
          ? cause.message
          : `The ${type} could not be ${scheduled ? "unscheduled" : "unpublished"}.`,
      );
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
      {!scheduled && (
        <DialogBackdrop className={`fixed inset-0 bg-black/40 ${isPage ? "z-30" : ""}`} />
      )}
      <DialogContent
        data-testid="update-flow-modal"
        finalFocus={finalFocus}
        className={scheduled ? fullscreen : isPage ? panel + pagePanel : panel}
      >
        {scheduled ? (
          <>
            <header className={flowHeader}>
              <DialogTitle className="text-[15px] font-semibold">Unschedule</DialogTitle>
              <DialogClose type="button" disabled={running} className={outlinePill}>
                Close
              </DialogClose>
            </header>
            <div className={flowBody}>
              <h2 className={flowHeading} data-testid="update-flow-title">
                This {type} has been <span className={accent}>scheduled</span>
              </h2>
              <DialogDescription
                data-testid="update-flow-confirmation"
                className="my-6 text-[15px]"
              >
                Your {type} will be published on your site
                {post.published_at && clock && (
                  <>
                    {" "}
                    on <time dateTime={post.published_at}>{clock.format(post.published_at)}</time>
                  </>
                )}
                .
              </DialogDescription>
              {error && (
                <p role="alert" className="mb-5 rounded bg-red-50 p-3 text-sm text-red-700">
                  {error}
                </p>
              )}
              <Button
                type="button"
                data-testid="publish-revert-to-draft"
                disabled={running}
                className={mutedPill}
                onClick={() => void confirm()}
              >
                {running ? "Unscheduling…" : "Unschedule and revert to draft →"}
              </Button>
            </div>
          </>
        ) : (
          <>
            <DialogTitle className="text-3xl font-bold tracking-tight">
              {isPage ? "Unpublish" : "Unpublish post"}
            </DialogTitle>
            {isPage && (
              <p className="mt-5 text-2xl font-bold" data-testid="update-flow-title">
                This page has been published
              </p>
            )}
            <DialogDescription
              data-testid="update-flow-confirmation"
              className="my-5 text-gray-700"
            >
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
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

// A later change to the default audience must not relabel an earlier send.
function previousAudience(post: Post, onlyDefault: boolean) {
  const count = post.email?.email_count ?? 0;
  const filter = post.email_segment;
  const everyone =
    filter === "all" || (filter?.includes(freeSegment) && filter.includes(paidSegment));
  let kind = "";
  if (filter && filter !== "none" && !everyone) {
    kind = filter === freeSegment ? "free" : filter === paidSegment ? "paid" : "specific";
  }
  return [
    "Already sent to",
    count.toLocaleString("en-US"),
    kind,
    count === 1 ? "subscriber" : "subscribers",
    !onlyDefault && post.newsletter?.name && "of " + post.newsletter.name,
  ]
    .filter(Boolean)
    .join(" ");
}

export function PublishDialog({
  clock,
  type,
  open,
  onClose,
  onPublish,
  onPrepareEmail,
  onPreview,
  openingPreview,
  finalFocus,
  title,
  newsletter,
  post,
  canCountRecipients,
  visibility,
  tierIds,
}: {
  clock?: ScheduleClock;
  type: EditorialType;
  open: boolean;
  onClose: () => void;
  onPublish: (options: { publishedAt?: string; send?: NewsletterSend }) => Promise<void>;
  onPrepareEmail: () => Promise<void>;
  onPreview: () => void;
  openingPreview: boolean;
  finalFocus: () => HTMLElement | null;
  title: string;
  newsletter?: NewsletterOptions;
  post?: Post;
  canCountRecipients: boolean;
  visibility: PostVisibility;
  tierIds: readonly string[];
}) {
  const [reviewing, setReviewing] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState("");
  const [section, setSection] = useState<"mode" | "recipients" | "timing">();
  const timingOpen = section === "timing";
  const modeOpen = section === "mode";
  const [mode, setMode] = useState<"web" | "email">();
  const [choices, setChoices] = useState<Audience>();
  const [sendReview, setSendReview] = useState<NewsletterSend & { label: string }>();
  // Resolve the suggestion only after the staff settings read. Keep the selected
  // clock with the fields so a refresh can't reinterpret an entered wall time.
  const [schedule, setSchedule] = useState<ScheduleClock>();
  const scheduled = Boolean(schedule);
  const [fields, setFields] = useState<ScheduleFieldsValue>({ date: "", time: "" });
  const acceptedFields = useRef(fields);
  const [timingError, setTimingError] = useState("");
  const timingId = useId();
  const modeId = useId();
  const dateInput = useRef<HTMLInputElement>(null);
  const timeInput = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  const publishedAt = schedule?.timestamp(fields) ?? null;
  const email = post?.email;
  const settings = newsletter?.settings.data;
  const audience =
    choices ?? defaultAudience(visibility, tierIds, newsletter?.tiers, settings?.filter);
  const segment = audienceSegment(audience);
  const defaultTiersPending =
    !choices &&
    !settings?.filter &&
    visibility === "tiers" &&
    (newsletter?.tierDirectory.isPending ?? false);
  const available = !email && newsletter?.settings.isSuccess && newsletter.settings.data.available;
  const deliveryEnabled = available && newsletter?.deliveryEnabled;
  const selectedCount = useRecipientCount(
    newsletter?.selected,
    segment,
    Boolean(
      open &&
      available &&
      canCountRecipients &&
      !newsletter?.directory.isError &&
      !defaultTiersPending,
    ),
  );
  // Resolve the default once. Recounting a different audience must never opt the
  // writer into sending or undo a deliberate choice to publish on the web only.
  // Even a submitted edition needs the current policy and directory before
  // showing its read-only audience. It never needs a new recipient count.
  const needsSettings = !email || email.status === "submitted";
  const initializing =
    open &&
    !mode &&
    newsletter &&
    needsSettings &&
    (newsletter.settings.isFetching ||
      newsletter.directory.isFetching ||
      (deliveryEnabled && (defaultTiersPending || selectedCount.isFetching)));
  const inputsFailed =
    needsSettings && newsletter && (newsletter.settings.isError || newsletter.directory.isError);
  if (open && !mode && !initializing && !inputsFailed) {
    setMode(
      deliveryEnabled &&
        settings?.defaultToEmail &&
        newsletter.selected &&
        canCountRecipients &&
        segment &&
        selectedCount.isSuccess &&
        selectedCount.data > 0
        ? "email"
        : "web",
    );
  }
  const sendEmail = mode === "email" && deliveryEnabled;
  const skipsEmail = sendEmail && !segment && Boolean(choices);
  const counting = sendEmail && canCountRecipients && Boolean(segment) && selectedCount.isFetching;

  useEffect(() => {
    if (!open || preparing || initializing) return;
    if (reviewing) reviewHeading.current?.focus();
    else continueButton.current?.focus();
  }, [open, preparing, reviewing, initializing]);

  function resetAndClose() {
    setReviewing(false);
    setError("");
    setSection(undefined);
    setMode(undefined);
    setChoices(undefined);
    setSendReview(undefined);
    setSchedule(undefined);
    acceptedFields.current = { date: "", time: "" };
    setFields(acceptedFields.current);
    setTimingError("");
    onClose();
  }

  async function continueToReview() {
    if (pending.current) return;
    setError("");
    if (scheduled && (!publishedAt || !canScheduleAt(publishedAt))) {
      setSection("timing");
      setTimingError(
        publishedAt ? "Choose a future date and time." : "Enter a publish date and time.",
      );
      requestAnimationFrame(() => {
        if (!fields.date) dateInput.current?.focus();
        else timeInput.current?.focus();
      });
      return;
    }
    if (sendEmail && !skipsEmail) {
      if (!deliveryEnabled || !newsletter.selected || newsletter.directory.isError) {
        setError("Newsletter delivery is unavailable.");
        return;
      }
      if (defaultTiersPending) {
        setError("Wait for the recipient tiers to load.");
        return;
      }
      if (!segment) {
        setError("Select at least one subscribed recipient.");
        return;
      }
      pending.current = true;
      setPreparing(true);
      try {
        const result =
          canCountRecipients && selectedCount.isPending
            ? await selectedCount.refetch({ cancelRefetch: false })
            : selectedCount;
        if (canCountRecipients && result.isError) {
          setError("Couldn’t load recipient counts. Check the audience and try again.");
          return;
        }
        const count = canCountRecipients ? result.data : undefined;
        if (count === 0) {
          setError("Select at least one subscribed recipient.");
          return;
        }
        const all = audience.free && audience.paid;
        const kind =
          audience.specific && audience.tierSlugs.length
            ? "specific"
            : audience.free
              ? "free"
              : "paid";
        const label = [
          all && "all",
          count?.toLocaleString(),
          !all && kind,
          count === 1 ? "subscriber" : "subscribers",
        ]
          .filter(Boolean)
          .join(" ");
        await onPrepareEmail();
        setSendReview({
          slug: newsletter.selected.slug,
          segment: all ? "all" : segment,
          label:
            newsletter.newsletters.length > 1 ? `${label} of ${newsletter.selected.name}` : label,
        });
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Couldn’t save the draft for review.");
        return;
      } finally {
        pending.current = false;
        setPreparing(false);
      }
    } else {
      setSendReview(undefined);
    }
    setReviewing(true);
  }

  function chooseSchedule() {
    if (!clock) return;
    const fallback = clock.defaultFields();
    const chosen = clock.timestamp(fields);
    const suggested = clock.timestamp(fallback);
    if (!chosen || (suggested && chosen < suggested)) {
      acceptedFields.current = fallback;
      setFields(fallback);
    }
    setSchedule(clock);
  }

  function commitSchedule(value: ScheduleFieldsValue, field: "date" | "time") {
    if (!schedule) return;
    const previous = acceptedFields.current;
    const next = {
      date: value.date || previous.date,
      time: value.time || previous.time,
    };
    // Keep the chosen occurrence on a second blur without edits.
    const heldTime =
      type === "post" &&
      !sendEmail &&
      next.time === previous.time &&
      (next.date === previous.date ? previous.heldTime : field === "date");
    const iso = schedule.timestamp({ ...next, heldTime });
    if (!iso) {
      setFields(next);
      setTimingError('Use a valid date and a time in 24-hour format, such as "15:00".');
      return;
    }
    const resolved = heldTime ? { ...schedule.fields(iso), heldTime } : next;
    acceptedFields.current = canScheduleAt(iso) ? resolved : schedule.earliestFields();
    setFields(acceptedFields.current);
    setTimingError("");
  }

  async function confirm() {
    if (pending.current) return;
    const canConfirm = type === "post" && !sendReview ? canConfirmWebPostSchedule : canScheduleAt;
    if (scheduled && (!publishedAt || !canConfirm(publishedAt))) {
      setError(schedulePassed);
      return;
    }
    if (
      sendReview &&
      (!deliveryEnabled ||
        newsletter.directory.isError ||
        !newsletter.newsletters.some(({ slug }) => slug === sendReview.slug))
    ) {
      setError("Newsletter delivery is unavailable. Go back to review your settings.");
      return;
    }
    pending.current = true;
    setPublishing(true);
    setError("");
    try {
      await onPublish({ publishedAt: publishedAt ?? undefined, send: sendReview });
      resetAndClose();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : `The ${type} could not be ${scheduled ? "scheduled" : "published"}.`,
      );
    } finally {
      pending.current = false;
      setPublishing(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending.current) resetAndClose();
      }}
    >
      <DialogContent
        data-testid="publish-flow-modal"
        finalFocus={finalFocus}
        className={`${fullscreen} font-['Koenig_Inter',sans-serif]`}
      >
        <header className={flowHeader}>
          <span aria-hidden="true" className="text-[15px] font-semibold">
            Publish
          </span>
          <div className="flex items-center gap-2">
            <DialogClose
              type="button"
              aria-label={type === "page" ? "Close" : "Close publishing"}
              disabled={publishing || openingPreview || preparing}
              className="rounded-full px-3 py-1.5 text-[13px] font-medium hover:bg-gray-100 disabled:opacity-50"
            >
              Close
            </DialogClose>
            <Button
              type="button"
              disabled={publishing || openingPreview || preparing}
              className={outlinePill}
              onClick={onPreview}
            >
              {openingPreview ? "Opening preview…" : "Preview"}
            </Button>
          </div>
        </header>
        <div className={flowBody}>
          <DialogTitle className={`mb-6 ${flowHeading}`}>
            <span className={`block ${accent}`}>Ready, set, publish.</span>
            Share it with the world.
          </DialogTitle>
          {inputsFailed ? (
            <p role="alert">
              Couldn’t load publication settings.{" "}
              <Button
                type="button"
                className="underline"
                onClick={() => {
                  if (newsletter.settings.isError) void newsletter.settings.refetch();
                  if (newsletter.directory.isError) void newsletter.directory.refetch();
                }}
              >
                Try again
              </Button>
            </p>
          ) : reviewing ? (
            <div data-testid="publish-flow-confirm">
              <h3 ref={reviewHeading} tabIndex={-1} className="sr-only">
                Final review
              </h3>
              <p className="mb-6 text-[15px]">
                {publishedAt && schedule ? (
                  <>
                    On{" "}
                    <time className="font-bold" dateTime={publishedAt}>
                      {schedule.format(publishedAt)}
                    </time>{" "}
                    your {type} will be published on your site.
                  </>
                ) : sendReview ? (
                  <>
                    Your post will be published on your site, and delivered to{" "}
                    <strong>{sendReview.label}</strong>.
                  </>
                ) : type === "post" ? (
                  <>
                    Your post will be published on your site.
                    {skipsEmail &&
                      " It won’t be sent as a newsletter, because no recipients are selected."}
                  </>
                ) : (
                  <>
                    Your {type} <strong>{title || "(Untitled)"}</strong> will be published on your
                    site.
                  </>
                )}
              </p>
              {email && email.status !== "submitted" && (
                <p className="mb-6 text-[15px]">
                  Republishing can resume this newsletter for remaining subscribers.
                </p>
              )}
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
                  className={mutedPill}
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
                  className={`${pill} ml-auto bg-[#008d51] text-white hover:bg-[#007a46]`}
                  onClick={() => void confirm()}
                >
                  {publishing
                    ? sendReview
                      ? "Publishing and queueing email…"
                      : scheduled
                        ? "Scheduling…"
                        : "Publishing…"
                    : sendReview
                      ? "Publish & send, right now"
                      : `Publish ${type}, ${publishedAt && schedule ? `on ${schedule.day(publishedAt)}` : "right now"}`}
                </Button>
              </div>
            </div>
          ) : initializing ? (
            <p role="status">Loading publication settings…</p>
          ) : (
            <div data-testid="publish-flow-options">
              <div
                inert={preparing}
                className="mb-6 divide-y divide-black/10 text-[15px] font-medium"
              >
                <div data-testid="publish-setting-publish-type">
                  {newsletter && deliveryEnabled ? (
                    <>
                      <Button
                        type="button"
                        aria-expanded={modeOpen}
                        aria-controls={modeId}
                        className="flex min-h-14 w-full items-center gap-3 px-1 text-left"
                        onClick={() => setSection(modeOpen ? undefined : "mode")}
                      >
                        <Send size={16} aria-hidden />
                        {sendEmail ? "Publish and email" : "Publish"}
                        <ChevronDown
                          size={16}
                          aria-hidden
                          className={`ml-auto shrink-0 ${modeOpen ? "rotate-180" : ""}`}
                        />
                      </Button>
                      <div
                        id={modeId}
                        hidden={!modeOpen}
                        className="pb-5 pl-8 pr-1 text-[13px] leading-4"
                      >
                        <fieldset className="grid gap-3">
                          <legend className="sr-only">How to publish</legend>
                          <label className="flex items-center gap-2">
                            <input
                              id="publish-type-publish+send"
                              type="radio"
                              name={modeId}
                              className="size-4 accent-[#101010]"
                              checked={sendEmail}
                              disabled={
                                !deliveryEnabled ||
                                scheduled ||
                                !newsletter.selected ||
                                newsletter.directory.isError
                              }
                              onChange={() => {
                                setMode("email");
                                setError("");
                              }}
                            />
                            Publish and email
                          </label>
                          <label className="flex items-center gap-2">
                            <input
                              id="publish-type-publish"
                              type="radio"
                              name={modeId}
                              className="size-4 accent-[#101010]"
                              checked={!sendEmail}
                              onChange={() => {
                                setMode("web");
                                setError("");
                              }}
                            />
                            Publish only
                          </label>
                        </fieldset>
                        {scheduled && (
                          <p className="mt-2 text-gray-600">
                            Email is available when publishing right now.
                          </p>
                        )}
                        {!newsletter.selected && (
                          <p className="mt-2 text-gray-600">No active newsletters.</p>
                        )}
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="flex min-h-14 w-full items-center gap-3 px-1 text-black/40"
                    >
                      <Send size={16} aria-hidden />{" "}
                      {type === "post" ? "Publish on site" : "Publish"}
                      <ChevronDown size={16} aria-hidden className="ml-auto" />
                    </button>
                  )}
                </div>
                {newsletter && available && (sendEmail || !deliveryEnabled) && (
                  <NewsletterAudience
                    options={newsletter}
                    open={section === "recipients"}
                    onToggle={() => setSection(section === "recipients" ? undefined : "recipients")}
                    canCount={canCountRecipients}
                    audience={audience}
                    selectedCount={selectedCount}
                    defaultTiersPending={defaultTiersPending}
                    onChange={(next) => {
                      setChoices(next);
                      setError("");
                    }}
                  />
                )}
                {deliveryEnabled && !sendEmail && (
                  <div data-testid="publish-setting-email-recipients">
                    <button
                      type="button"
                      disabled
                      className="flex min-h-14 w-full items-center gap-3 px-1 text-black/40"
                    >
                      <UsersRound size={16} aria-hidden />
                      Not sent as newsletter
                      <ChevronDown size={16} aria-hidden className="ml-auto" />
                    </button>
                  </div>
                )}
                {skipsEmail && (
                  <p className="mb-4 rounded-md bg-gray-100 p-3 text-[13px]">
                    No recipients are selected, so this post will be published without being
                    emailed.
                  </p>
                )}
                {post?.email?.status === "submitted" && newsletter && settings?.available && (
                  <div data-testid="publish-already-sent">
                    <button
                      type="button"
                      disabled
                      className="flex min-h-14 w-full items-center gap-3 px-1 text-left text-black/40"
                    >
                      <UsersRound size={16} aria-hidden className="shrink-0" />
                      {previousAudience(post, newsletter.newsletters.length === 1)}
                      <ChevronDown size={16} aria-hidden className="ml-auto shrink-0" />
                    </button>
                  </div>
                )}
                <div data-testid="publish-setting-publish-at">
                  <Button
                    type="button"
                    aria-expanded={timingOpen}
                    aria-controls={timingId}
                    className="flex min-h-14 w-full items-center gap-3 px-1 text-left"
                    onClick={() => setSection(timingOpen ? undefined : "timing")}
                  >
                    <Clock size={16} className="shrink-0" aria-hidden />
                    {publishedAt && schedule
                      ? schedule.relative(publishedAt)
                      : scheduled
                        ? "Schedule for later"
                        : "Right now"}
                    <ChevronDown
                      size={16}
                      aria-hidden
                      className={`ml-auto shrink-0 ${timingOpen ? "rotate-180" : ""}`}
                    />
                  </Button>
                  <div id={timingId} hidden={!timingOpen} className="pb-4 pl-8 pr-1">
                    <div className="grid items-end gap-3 sm:grid-cols-[auto_minmax(0,280px)] sm:justify-between">
                      <fieldset className="grid gap-2 text-[13px]">
                        <legend className="sr-only">When to publish</legend>
                        <label
                          htmlFor={`${timingId}-now`}
                          className="inline-flex items-center gap-2"
                        >
                          <input
                            id={`${timingId}-now`}
                            type="radio"
                            name={timingId}
                            className="size-4 accent-[#101010]"
                            checked={!scheduled}
                            onChange={() => {
                              setSchedule(undefined);
                              setTimingError("");
                            }}
                          />
                          Set it live now
                        </label>
                        <label
                          htmlFor={`${timingId}-later`}
                          className="inline-flex items-center gap-2"
                        >
                          <input
                            id={`${timingId}-later`}
                            type="radio"
                            name={timingId}
                            className="size-4 accent-[#101010]"
                            checked={scheduled}
                            disabled={sendEmail || !clock}
                            onChange={chooseSchedule}
                          />
                          Schedule for later
                        </label>
                      </fieldset>
                      {sendEmail && (
                        <p className="text-[13px] text-gray-600">
                          Choose Publish only to schedule a post.
                        </p>
                      )}
                      {!clock && !sendEmail && !schedule && (
                        <p role="status" className="text-[13px] text-gray-600">
                          Publication timezone unavailable.
                        </p>
                      )}
                      {schedule && (
                        <ScheduleFields
                          label="Schedule publication"
                          zoneLabel={publishedAt ? schedule.fields(publishedAt).label : ""}
                          compact
                          value={fields}
                          prefix="publish-schedule"
                          onChange={({ date, time }) => {
                            setFields({ date, time });
                            setTimingError("");
                          }}
                          onCommit={commitSchedule}
                          error={timingError}
                          dateRef={dateInput}
                          timeRef={timeInput}
                        />
                      )}
                    </div>
                  </div>
                </div>
              </div>
              {error && (
                <p role="alert" className="mb-5 rounded bg-red-50 p-3 text-sm text-red-700">
                  {error}
                </p>
              )}
              <Button
                ref={continueButton}
                type="button"
                data-testid="publish-continue"
                disabled={preparing || counting}
                className={`${pill} bg-[#101010] text-white hover:bg-black/85`}
                onClick={() => void continueToReview()}
              >
                {preparing
                  ? "Saving draft…"
                  : counting
                    ? "Counting subscribers…"
                    : "Continue, final review"}
                <ArrowRight size={16} aria-hidden />
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function PublishedDialog({
  clock,
  type,
  post,
  onClose,
  finalFocus,
  siteTitle,
}: {
  clock?: ScheduleClock;
  type: EditorialType;
  post?: Publication;
  onClose: () => void;
  finalFocus: () => HTMLElement | null;
  siteTitle: string;
}) {
  const isPage = type === "page";
  const scheduled = post?.status === "scheduled";
  const [copyMessage, setCopyMessage] = useState("");
  const excerpt = scheduled && post.html ? postExcerpt(post.html) : null;
  const author = post?.authors?.[0]?.name;

  async function copyLink() {
    if (!post?.url) return;
    try {
      // Scheduled posts use Ghost's shareable preview until publication.
      await navigator.clipboard.writeText(post.url);
      setCopyMessage("Link copied");
    } catch {
      setCopyMessage("Could not copy the link.");
    }
  }

  return (
    <Dialog
      open={Boolean(post)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogBackdrop
        className={`fixed inset-0 ${scheduled ? "z-30 bg-black/30" : `bg-black/40 ${isPage ? "z-30" : ""}`}`}
      />
      <DialogContent
        finalFocus={finalFocus}
        className={
          scheduled || isPage
            ? "fixed inset-x-0 top-6 z-40 mx-auto w-[calc(100%-2rem)] max-w-[540px] rounded-lg bg-white p-6 shadow-xl sm:top-16 sm:p-8"
            : panel
        }
      >
        {scheduled ? (
          <>
            <DialogClose
              type="button"
              aria-label="Close"
              className="absolute top-5 right-5 rounded p-1 text-gray-500 hover:bg-gray-100"
            >
              <X size={20} aria-hidden />
            </DialogClose>
            <DialogTitle className="pr-8 text-[28px] font-bold tracking-tight text-[#007844]">
              All set!
            </DialogTitle>
            <DialogDescription className="sr-only">
              Your {type}{" "}
              {post.published_at && clock
                ? `will be published on ${clock.format(post.published_at)} ${clock.fields(post.published_at).label}.`
                : "is scheduled."}
            </DialogDescription>
            <a
              href={post.url}
              target="_blank"
              rel="noreferrer"
              className="mt-5 block rounded-xl border border-black/10 px-6 pt-5 pb-6 text-sm hover:border-black/30"
            >
              <p className="font-semibold">{post.title}</p>
              {excerpt && <p className="line-clamp-2 text-[13px]">{excerpt}</p>}
              {(siteTitle || author) && (
                <p className="mt-2 text-[13px]">
                  <strong>{siteTitle}</strong>
                  {siteTitle && author && " • "}
                  {author}
                </p>
              )}
            </a>
            {post.url && (
              <div className="mt-6 flex items-center justify-end gap-3">
                <p role="status" className="text-sm text-gray-600">
                  {copyMessage}
                </p>
                <Button
                  type="button"
                  className="inline-flex h-8 min-w-34 items-center justify-center gap-2 rounded-full bg-[#101010] px-4 text-[13px] font-semibold text-white hover:bg-black/85 sm:min-w-43"
                  onClick={() => void copyLink()}
                >
                  <Link size={14} aria-hidden /> Copy link
                </Button>
              </div>
            )}
          </>
        ) : (
          <>
            <DialogTitle
              className={`text-3xl font-bold tracking-tight ${isPage ? "text-emerald-800" : ""}`}
            >
              {isPage ? "Boom! It’s out there." : "Your post is published."}
            </DialogTitle>
            <DialogDescription
              className={isPage ? "text-3xl font-bold tracking-tight" : "mt-2 text-gray-600"}
            >
              {isPage
                ? "Your page is published."
                : post?.emailRequested
                  ? "Couldn’t verify newsletter delivery."
                  : "Spread the word!"}
            </DialogDescription>
            {isPage ? (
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
              {!isPage && (
                <a href={post?.url} target="_blank" rel="noreferrer" className={primary}>
                  View post <ExternalLink size={16} aria-hidden />
                </a>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function postExcerpt(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const firstParagraph = template.content.querySelector("p");
  return (firstParagraph?.textContent ?? "").trim().slice(0, 240);
}

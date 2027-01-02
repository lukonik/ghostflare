import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { AdminError, getAdmin } from "../api";
import { isStaffRole } from "../../auth/roles";
import type { StaffUser } from "../staff-access";
import { tagKey, tagsKey, type SelectedTag } from "../tags/api";
import type { TierReference } from "../tiers/api";
import {
  canEditPost,
  draftSlug,
  editorialResources,
  editorUrl,
  loadPost,
  usesManualUpdates,
  writePost,
  type Canvas,
  type EditorialType,
  type Post,
  type PostAuthor,
  type PostVisibility,
} from "./content";
import type { NewsletterSend } from "./newsletter";
import { canConfirmWebPostSchedule, canScheduleAt, schedulePassed } from "./schedule";
import {
  mediaMetadataTimeout,
  uploadFeatureImage,
  type PendingUpload,
  type UploadLabel,
} from "./upload";

const autosaveDelay = 3000;
const noTags: readonly SelectedTag[] = [];
const noAuthors: readonly PostAuthor[] = [];
const noTiers: readonly TierReference[] = [];
export const authorsRequired = "At least one author is required.";
export const tiersRequired = "Select at least one tier.";
export const subjectTooLong = "Email subject cannot be longer than 300 characters.";

class BlockedDraft extends Error {
  constructor(readonly reason: "conflict" | "deleted" | "forbidden") {
    super(
      reason === "conflict"
        ? "Someone else has edited this post since you opened it. Reload the editor to get their changes before publishing."
        : reason === "forbidden"
          ? "You no longer have permission to edit this post. Copy your content to keep your changes."
          : "This post has been deleted. Copy your content and paste it into a new post to keep it.",
    );
  }
}

export function expiredSession(error: unknown) {
  return (
    error instanceof AdminError &&
    (error.status === 401 || (error.status === 403 && error.message === "Authorization failed"))
  );
}

// The Admin session belongs to the browser, not the tab. Never adopt a
// different writer or silently rebase onto a newer or published revision.
export async function confirmDraftWriter(previous: Post, writerId: string) {
  const {
    users: [current],
  } = await getAdmin<{ users: StaffUser[] }>("users/me/?include=roles");
  if (
    !current ||
    current.id !== writerId ||
    current.status !== "active" ||
    current.roles?.length !== 1 ||
    !isStaffRole(current.roles[0].name)
  ) {
    throw new Error("Sign in as the original writer before retrying this save.");
  }
  const latest = await loadPost("post", previous.id);
  if (
    previous.status !== "draft" ||
    latest.id !== previous.id ||
    latest.status !== "draft" ||
    latest.updated_at !== previous.updated_at
  )
    throw new BlockedDraft("conflict");
  if (!canEditPost(current, latest)) throw new BlockedDraft("forbidden");
}

type SaveTrigger = "timer" | "retry" | "resume";

function subjectSaveFailure(error: unknown) {
  if (error instanceof AdminError) {
    if (error.code === "UPDATE_COLLISION") return new BlockedDraft("conflict");
    if (error.status === 404) return new BlockedDraft("deleted");
    if (error.status === 422)
      return new Error("Validation failed: " + (error.context || error.message));
  }
  return error;
}

function invalidSubject(value: string | null | undefined) {
  return !!value && Array.from(value).length > 300;
}

function sameTags(before = noTags, after = noTags) {
  return (
    before.length === after.length &&
    before.every((tag, index) => tagKey(tag) === tagKey(after[index]))
  );
}

// Until the server creates the draft, the displayed publication default and
// an explicit selection of the same audience have different save behavior.
type DraftCanvas = Canvas & { inheritedAccess?: boolean };

function sameCanvas(before: DraftCanvas, after: DraftCanvas) {
  return (
    before.title === after.title &&
    before.feature_image === after.feature_image &&
    before.feature_image_alt === after.feature_image_alt &&
    before.email_subject === after.email_subject &&
    before.lexical === after.lexical &&
    sameAccess(before, after) &&
    sameTags(before.tags, after.tags) &&
    sameAuthors(before.authors, after.authors) &&
    before.show_title_and_feature_image === after.show_title_and_feature_image
  );
}

function paidTiers(tiers = noTiers) {
  return tiers.filter((tier) => tier.type !== "free");
}

function sameAccess(before: DraftCanvas, after: DraftCanvas) {
  if (before.inheritedAccess !== after.inheritedAccess) return false;
  if (before.visibility !== after.visibility) return false;
  if (before.visibility !== "tiers") return true;
  const previous = paidTiers(before.tiers);
  const next = paidTiers(after.tiers);
  return (
    previous.length === next.length &&
    previous.every(({ id }) => next.some((tier) => tier.id === id))
  );
}

function accessChange(before: DraftCanvas, after: DraftCanvas, creating = false): Partial<Canvas> {
  if (sameAccess(before, after)) return {};
  if (after.visibility === "tiers") {
    if (!after.tiers?.length) {
      if (creating) return {};
      throw new Error(tiersRequired);
    }
    return { visibility: after.visibility, tiers: after.tiers };
  }
  return {
    visibility: after.visibility,
    tiers: before.visibility === "tiers" ? noTiers : undefined,
  };
}

function sameAuthors(before = noAuthors, after = noAuthors) {
  return before.length === after.length && before.every(({ id }, index) => id === after[index].id);
}

export function usePostEditor(
  type: EditorialType,
  initial: Post | undefined,
  title: string,
  writer: PostAuthor,
  revertOpen: boolean,
  initialAccess: Pick<Canvas, "visibility" | "tiers">,
) {
  const queryClient = useQueryClient();
  const savedPost = useRef(initial);
  const [post, setPost] = useState(initial);
  const [access, setAccess] = useState({
    visibility: initialAccess.visibility,
    tiers: paidTiers(initialAccess.tiers),
  });
  const [tags, setTags] = useState(initial?.tags ?? noTags);
  const [authors, setAuthors] = useState(
    initial
      ? (initial.authors ?? (initial.primary_author ? [initial.primary_author] : noAuthors))
      : [writer],
  );
  const [showTitle, setShowTitle] = useState(initial?.show_title_and_feature_image ?? true);
  const [feature, setFeature] = useState({
    feature_image: initial?.feature_image ?? null,
    feature_image_alt: initial?.feature_image_alt ?? null,
  });
  const [subject, setSubject] = useState(
    type === "post" ? (initial?.email_subject ?? null) : undefined,
  );
  const editingSubject = useRef(false);
  const savedCanvas = useRef<DraftCanvas>({
    title,
    ...feature,
    email_subject: subject,
    lexical: initial?.lexical ?? null,
    ...access,
    inheritedAccess: !initial,
    tags,
    authors,
    show_title_and_feature_image: type === "page" ? showTitle : undefined,
  });
  const liveCanvas = useRef<DraftCanvas>(savedCanvas.current);
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef<Promise<Post | undefined> | undefined>(undefined);
  const savingSettings = useRef(false);
  const transition = useRef<Promise<Post> | undefined>(undefined);
  const uploads = useRef(new Set<PendingUpload>());
  const idle = useRef(new Set<() => void>());
  const [uploadLabel, setUploadLabel] = useState<UploadLabel>();
  const startUpload = useCallback((label: UploadLabel) => {
    let stagingTimer: number | undefined;
    const upload: PendingUpload = {
      label,
      stage(url, onTimeout) {
        // Koenig may need a second read (for instance, custom artwork
        // dimensions) before the URL reaches the node. Bound that wait.
        upload.src = url;
        stagingTimer = window.setTimeout(onTimeout, mediaMetadataTimeout);
      },
      done() {
        window.clearTimeout(stagingTimer);
        if (!uploads.current.delete(upload)) return;
        setUploadLabel(uploads.current.values().next().value?.label);
        if (uploads.current.size) return;
        for (const resume of idle.current) resume();
        idle.current.clear();
      },
    };
    uploads.current.add(upload);
    setUploadLabel((current) => current ?? label);
    return upload;
  }, []);

  const [dirty, setDirty] = useState(false);

  // Ghost refreshes the status at the deadline. A Cron delivery may arrive
  // later, so confirm the transition before offering Unpublish. Never change
  // the action under an open confirmation or rebase over another staff edit.
  useEffect(() => {
    if (revertOpen || post?.status !== "scheduled" || !post.published_at) return;
    const deadline = Date.parse(post.published_at);
    let canceled = false;
    let timeout: number;
    let attempts = 0;
    async function check(scheduled: Post) {
      if (canceled || savedPost.current !== scheduled) return;
      const remaining = deadline - Date.now();
      if (remaining > 0) {
        timeout = window.setTimeout(
          () => void check(scheduled),
          Math.min(remaining, 2_147_483_647),
        );
        return;
      }
      const current = await loadPost(type, scheduled.id).catch(() => undefined);
      if (canceled || savedPost.current !== scheduled) return;
      if (!current || current.status === "scheduled" || pending.current || transition.current) {
        if (++attempts < 7) timeout = window.setTimeout(() => void check(scheduled), 15_000);
        // Cover a missed delivery up to nine minutes late. After +90s,
        // check at most eight more times at the one-minute Cron cadence,
        // only while Admin confirms this same scheduled revision.
        else if (
          attempts < 15 &&
          current?.status === "scheduled" &&
          current.updated_at === scheduled.updated_at
        ) {
          timeout = window.setTimeout(() => void check(scheduled), 60_000);
        }
        return;
      }
      if (
        current.status === "published" &&
        current.published_at === scheduled.published_at &&
        current.slug === scheduled.slug &&
        sameCanvas(scheduled, current)
      ) {
        savedPost.current = current;
        setPost(current);
        void queryClient.invalidateQueries({
          queryKey: ["admin", editorialResources[type].plural],
        });
      }
    }
    void check(post);
    return () => {
      canceled = true;
      window.clearTimeout(timeout);
    };
  }, [post, queryClient, revertOpen, type]);

  // A saved title may still need a suggestion on the next body edit.
  const retrySlug = useRef(false);
  // The open draft keeps its original revision until the editor is reloaded.
  // A queued blur, shortcut or autosave must observe the same refusal.
  const blockedDraft = useRef<BlockedDraft | null>(null);
  // A refused autosave stays paused through Cancel, offline/online changes
  // and queued blurs. Only explicit Retry or successful sign-in can resume it.
  const interrupted = useRef(false);
  const [reauthenticating, setReauthenticating] = useState(false);
  const save = useMutation({
    mutationFn: async ({
      trigger,
      ...canvas
    }: Partial<Canvas> & { saveRevision?: boolean; trigger?: SaveTrigger }) => {
      const previous = savedPost.current;
      const proposal = await draftSlug(initial, previous, canvas.title, retrySlug.current);
      let saved: Post;
      try {
        if (interrupted.current && previous) {
          try {
            await confirmDraftWriter(previous, writer.id);
          } catch (error) {
            if (error instanceof BlockedDraft) blockedDraft.current = error;
            // Retry on a still expired browser gets the normal refused PUT.
            // Once sign-in succeeds, missing identity must stop the replay.
            if (trigger !== "retry" || !expiredSession(error)) throw error;
          }
        }
        // A retry after a network failure or a blur can submit the same edit
        // as the timer. Bind each path to the writer who opened the draft.
        const expectedWriter =
          type === "post" && previous?.status === "draft" ? writer.id : undefined;
        saved = await writePost(
          type,
          { ...canvas, slug: proposal?.slug, expectedWriter },
          previous,
        );
        interrupted.current = false;
      } catch (error) {
        if (error instanceof AdminError && error.code === "DRAFT_WRITER_CHANGED") {
          interrupted.current = true;
          throw error;
        }
        if (
          type === "post" &&
          previous?.status === "draft" &&
          trigger &&
          error instanceof AdminError &&
          error.status === 403 &&
          error.context === "You do not have permission to edit posts"
        ) {
          blockedDraft.current = new BlockedDraft("forbidden");
          throw blockedDraft.current;
        }
        if (
          type === "post" &&
          previous?.status === "draft" &&
          (trigger === "timer" || trigger === "retry") &&
          expiredSession(error)
        ) {
          window.clearTimeout(timer.current);
          interrupted.current = true;
          setReauthenticating(true);
          throw new Error("Your session expired. Retry to sign in again.");
        }
        if (previous?.status !== "draft" || canvas.email_subject === undefined) throw error;
        const failure = subjectSaveFailure(error);
        if (failure instanceof BlockedDraft) blockedDraft.current = failure;
        throw failure;
      }
      if (proposal) retrySlug.current = proposal.retry;
      return saved;
    },
  });
  const changeStatus = useMutation({
    mutationFn: ({
      canvas,
      post,
      status,
      publishedAt,
      send,
    }: {
      canvas: Partial<Canvas>;
      post: Post;
      status: Post["status"];
      publishedAt?: string | null;
      send?: NewsletterSend;
    }) => writePost(type, canvas, post, status, publishedAt, send),
  });

  function stage(canvas: DraftCanvas) {
    liveCanvas.current = canvas;
    setDirty(!sameCanvas(canvas, savedCanvas.current));
  }

  function initializeBody(lexical: string) {
    // Lexical may normalize the loaded document. That is the editing baseline.
    savedCanvas.current = { ...savedCanvas.current, lexical };
    stage({ ...liveCanvas.current, lexical });
  }

  function stageTitle(value: string) {
    stage({ ...liveCanvas.current, title: value.trim() });
  }

  function stageFeature(image: string, alt: string | null) {
    const next = { feature_image: image, feature_image_alt: alt };
    setFeature(next);
    stage({ ...liveCanvas.current, ...next });
  }

  async function chooseFeature(file: File, signal: AbortSignal) {
    if (
      transition.current ||
      usesManualUpdates(savedPost.current) ||
      liveCanvas.current.feature_image
    )
      return;
    await uploadFeatureImage(file, signal, startUpload("image"), (url) =>
      stageFeature(url, liveCanvas.current.feature_image_alt ?? null),
    );
    void flush().catch(() => {});
  }

  function stageFeatureAlt(value: string) {
    const image = liveCanvas.current.feature_image;
    if (!image || transition.current || usesManualUpdates(savedPost.current)) return;
    stageFeature(image, value || null);
    schedule(autosaveDelay);
  }

  function stageSubject(value: string) {
    if (
      !interrupted.current &&
      save.error &&
      save.variables?.email_subject !== undefined &&
      !blockedDraft.current
    )
      save.reset();
    editingSubject.current = true;
    setSubject(value);
    stage({ ...liveCanvas.current, email_subject: value });
  }

  function editVisibility(value: PostVisibility) {
    const tiers = value === "tiers" ? paidTiers(liveCanvas.current.tiers) : noTiers;
    setAccess({ visibility: value, tiers: [...tiers] });
    stage({ ...liveCanvas.current, visibility: value, tiers, inheritedAccess: false });
    if (value !== "tiers" || tiers.length) void flushSettings().catch(() => {});
  }

  function editTiers(tiers: readonly TierReference[]) {
    setAccess({ visibility: "tiers", tiers: [...tiers] });
    stage({ ...liveCanvas.current, visibility: "tiers", tiers, inheritedAccess: false });
    if (tiers.length && !usesManualUpdates(savedPost.current)) void flushSettings().catch(() => {});
  }

  function editShowTitle(value: boolean) {
    setShowTitle(value);
    stage({ ...liveCanvas.current, show_title_and_feature_image: value });
    if (savedPost.current) void flushSettings().catch(() => {});
  }

  function editTags(value: readonly SelectedTag[]) {
    setTags(value);
    stage({ ...liveCanvas.current, tags: value });
    if (savedPost.current) void flushSettings().catch(() => {});
  }

  function editAuthors(value: readonly PostAuthor[]) {
    setAuthors(value);
    stage({ ...liveCanvas.current, authors: value });
    if (value.length && savedPost.current) void flushSettings().catch(() => {});
  }

  function validateAuthors() {
    if (liveCanvas.current.authors?.length === 0) throw new Error(authorsRequired);
  }

  function stageBody(lexical: string, sources: Set<string>) {
    stage({ ...liveCanvas.current, lexical });
    // The upload promise resolves before Koenig updates the node. Only release
    // the guard once this exact URL has entered the staged document.
    for (const upload of uploads.current) {
      if (upload.src && sources.has(upload.src)) upload.done();
    }
    if (!usesManualUpdates(savedPost.current)) schedule(autosaveDelay);
  }

  function schedule(delay: number) {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      void flush(false, "timer").catch(() => {});
    }, delay);
  }

  function flush(saveRevision = false, trigger?: SaveTrigger): Promise<Post | undefined> {
    window.clearTimeout(timer.current);
    if (blockedDraft.current) return Promise.reject(blockedDraft.current);
    if (interrupted.current && trigger !== "retry" && trigger !== "resume")
      return Promise.reject(save.error ?? new Error("Retry to sign in again."));
    if (invalidSubject(liveCanvas.current.email_subject))
      return Promise.reject(new Error(subjectTooLong));
    editingSubject.current = false;
    if (liveCanvas.current.email_subject === "") {
      setSubject(null);
      stage({ ...liveCanvas.current, email_subject: null });
    }
    if (liveCanvas.current.authors?.length === 0) return Promise.reject(new Error(authorsRequired));
    if (uploads.current.size)
      return new Promise<void>((resolve) => idle.current.add(resolve)).then(() =>
        flush(saveRevision, trigger),
      );
    if (transition.current) return transition.current;
    if (pending.current && savingSettings.current)
      return pending.current.then(() => flush(saveRevision, trigger));
    if (!pending.current) {
      pending.current = saveChanges(saveRevision, trigger).finally(() => {
        pending.current = undefined;
      });
    }
    return pending.current;
  }

  async function flushSettings(): Promise<Post | undefined> {
    validateAuthors();
    if (transition.current) return transition.current;
    if (!usesManualUpdates(savedPost.current)) return flush();
    if (pending.current) {
      await pending.current;
      return flushSettings();
    }
    const snapshot = liveCanvas.current;
    const { show_title_and_feature_image, tags, authors } = snapshot;
    const baseline = savedCanvas.current;
    const settings = {
      ...accessChange(baseline, snapshot),
      tags: sameTags(tags, baseline.tags) ? undefined : tags,
      authors: sameAuthors(authors, baseline.authors) ? undefined : authors,
      show_title_and_feature_image:
        show_title_and_feature_image !== baseline.show_title_and_feature_image
          ? show_title_and_feature_image
          : undefined,
    };
    if (
      settings.visibility === undefined &&
      settings.show_title_and_feature_image === undefined &&
      settings.tags === undefined &&
      settings.authors === undefined
    )
      return savedPost.current;
    // Canvas edits wait for Update while the settings save separately.
    savingSettings.current = true;
    pending.current = save
      .mutateAsync(settings)
      .then((post) => {
        acknowledge(
          post,
          {
            ...baseline,
            visibility: snapshot.visibility,
            tiers: snapshot.tiers,
            show_title_and_feature_image,
            tags,
            authors,
          },
          settings.tags,
        );
        return post;
      })
      .finally(() => {
        pending.current = undefined;
        savingSettings.current = false;
      });
    return pending.current;
  }

  async function saveChanges(saveRevision: boolean, trigger?: SaveTrigger) {
    while (!uploads.current.size && !sameCanvas(liveCanvas.current, savedCanvas.current)) {
      validateAuthors();
      const snapshot = liveCanvas.current;
      const baseline = savedCanvas.current;
      const creating = !savedPost.current;
      const accessPatch = accessChange(baseline, snapshot, creating);
      const incompleteAccess =
        creating && snapshot.visibility === "tiers" && !snapshot.tiers?.length;
      const savedSnapshot = incompleteAccess
        ? {
            ...snapshot,
            visibility: baseline.visibility,
            tiers: baseline.tiers,
            inheritedAccess: baseline.inheritedAccess,
          }
        : snapshot;
      if (sameCanvas(savedSnapshot, baseline)) break;
      const subjectChanged = snapshot.email_subject !== baseline.email_subject;
      const featureChanged =
        snapshot.feature_image !== baseline.feature_image ||
        snapshot.feature_image_alt !== baseline.feature_image_alt;
      // Changing just the subject must not replace the stored body with
      // Koenig's possibly normalized serialization of the loaded document.
      if (
        subjectChanged &&
        sameCanvas(snapshot, { ...baseline, email_subject: snapshot.email_subject })
      ) {
        const post = await save.mutateAsync({
          email_subject: snapshot.email_subject,
          saveRevision,
          trigger,
        });
        acknowledge(post, snapshot);
        // A second edit may still have focus when this save returns.
        if (editingSubject.current) break;
        continue;
      }
      const tags = sameTags(snapshot.tags, savedCanvas.current.tags) ? undefined : snapshot.tags;
      const post = await save.mutateAsync({
        ...snapshot,
        saveRevision,
        trigger,
        title:
          featureChanged && !creating && snapshot.title === baseline.title
            ? undefined
            : snapshot.title,
        feature_image: featureChanged ? snapshot.feature_image : undefined,
        feature_image_alt: featureChanged ? snapshot.feature_image_alt : undefined,
        email_subject: subjectChanged ? snapshot.email_subject : undefined,
        visibility: undefined,
        tiers: undefined,
        ...accessPatch,
        tags,
        authors:
          savedPost.current && sameAuthors(snapshot.authors, savedCanvas.current.authors)
            ? undefined
            : snapshot.authors,
        lexical:
          (type === "page" || subjectChanged || featureChanged) &&
          savedPost.current &&
          snapshot.lexical === savedCanvas.current.lexical
            ? undefined
            : snapshot.lexical,
        show_title_and_feature_image:
          snapshot.show_title_and_feature_image !== savedCanvas.current.show_title_and_feature_image
            ? snapshot.show_title_and_feature_image
            : undefined,
      });
      if (!savedPost.current && location.hash.replace(/\/$/, "") === editorUrl(type).slice(0, -1)) {
        history.replaceState(history.state, "", editorUrl(type, post.id));
      }
      acknowledge(post, savedSnapshot, tags);
      if (editingSubject.current) break;
      if (usesManualUpdates(post) || (incompleteAccess && sameCanvas(liveCanvas.current, snapshot)))
        break;
    }
    return savedPost.current;
  }

  function acknowledge(post: Post, canvas: DraftCanvas, submittedTags?: readonly SelectedTag[]) {
    const returnedTags = post.tags ?? canvas.tags;
    const liveTags = liveCanvas.current.tags;
    if (sameTags(liveTags, canvas.tags)) {
      liveCanvas.current = { ...liveCanvas.current, tags: returnedTags };
      setTags(returnedTags ?? noTags);
    } else if (submittedTags && returnedTags?.length === submittedTags.length) {
      // A save can give an inline tag an ID while the live selection changes.
      // Reconcile the surviving entries without replacing its newer order.
      const saved = new Map(submittedTags.map((tag, index) => [tagKey(tag), returnedTags[index]]));
      const current = liveTags?.map((tag) => saved.get(tagKey(tag)) ?? tag);
      liveCanvas.current = { ...liveCanvas.current, tags: current };
      setTags(current ?? noTags);
    }
    const returnedAuthors = post.authors ?? canvas.authors;
    if (sameAuthors(liveCanvas.current.authors, canvas.authors)) {
      liveCanvas.current = { ...liveCanvas.current, authors: returnedAuthors };
      setAuthors(returnedAuthors ?? noAuthors);
    }
    const returnedAccess = {
      inheritedAccess: false,
      visibility: post.visibility,
      tiers: paidTiers(post.tiers ?? canvas.tiers),
    };
    if (sameAccess(liveCanvas.current, canvas)) {
      liveCanvas.current = { ...liveCanvas.current, ...returnedAccess };
      setAccess(returnedAccess);
    }
    savedPost.current = post;
    setPost(post);
    savedCanvas.current = {
      ...canvas,
      ...returnedAccess,
      tags: returnedTags,
      authors: returnedAuthors,
    };
    setDirty(!sameCanvas(liveCanvas.current, savedCanvas.current));
    void queryClient.invalidateQueries({ queryKey: ["admin", editorialResources[type].plural] });
    if (submittedTags) void queryClient.invalidateQueries({ queryKey: tagsKey });
  }

  function transitionTo(
    status: "published" | "draft" | "scheduled",
    { publishedAt, send }: { publishedAt?: string; send?: NewsletterSend } = {},
  ) {
    if (uploads.current.size) return Promise.reject(new Error("Wait for the upload to finish."));
    const canConfirm =
      status === "scheduled" && type === "post" && !send
        ? canConfirmWebPostSchedule
        : canScheduleAt;
    if (publishedAt && !canConfirm(publishedAt)) return Promise.reject(new Error(schedulePassed));
    if (!transition.current) {
      const previousSave = status === "draft" ? Promise.resolve(pending.current) : flush();
      transition.current = previousSave
        .then(async () => {
          if (uploads.current.size) throw new Error("Wait for the upload to finish.");
          validateAuthors();
          const post = savedPost.current;
          if (!post) throw new Error("Add a title or body before publishing.");
          if (post.status === status) throw new Error(`This ${type}'s status has already changed.`);
          if (publishedAt && !canConfirm(publishedAt)) throw new Error(schedulePassed);
          const canvas = liveCanvas.current;
          // Koenig can normalize an imported document when opening it. An
          // untouched field must survive withdrawal byte-for-byte.
          const baseline = savedCanvas.current;
          const tags = sameTags(canvas.tags, baseline.tags) ? undefined : canvas.tags;
          const result = await changeStatus.mutateAsync({
            canvas: {
              title: canvas.title !== baseline.title ? canvas.title : undefined,
              lexical: canvas.lexical !== baseline.lexical ? canvas.lexical : undefined,
              ...accessChange(baseline, canvas),
              tags,
              authors: sameAuthors(canvas.authors, baseline.authors) ? undefined : canvas.authors,
              show_title_and_feature_image:
                canvas.show_title_and_feature_image !== baseline.show_title_and_feature_image
                  ? canvas.show_title_and_feature_image
                  : undefined,
            },
            post,
            status,
            publishedAt: status === "draft" && post.status === "scheduled" ? null : publishedAt,
            send,
          });
          save.reset();
          acknowledge(result, canvas, tags);
          return result;
        })
        .finally(() => {
          transition.current = undefined;
        });
    }
    return transition.current;
  }

  async function beforeNavigation(): Promise<Post | undefined> {
    while (uploads.current.size) await new Promise<void>((resolve) => idle.current.add(resolve));
    if (!usesManualUpdates(savedPost.current) && !transition.current) {
      const post = await flush();
      if (uploads.current.size) return beforeNavigation();
      if (liveCanvas.current.visibility === "tiers" && !liveCanvas.current.tiers?.length)
        throw new Error(tiersRequired);
      return post;
    }
    while (transition.current || pending.current) await (transition.current ?? pending.current);
    if (uploads.current.size) return beforeNavigation();
    validateAuthors();
    if (!sameCanvas(liveCanvas.current, savedCanvas.current)) {
      throw new Error(`This ${type} has unsaved changes.`);
    }
    return savedPost.current;
  }

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (uploads.current.size || !sameCanvas(liveCanvas.current, savedCanvas.current))
        event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener("beforeunload", warn);
    };
  }, []);

  return {
    authors,
    beforeNavigation,
    feature,
    chooseFeature,
    stageFeatureAlt,
    startUpload,
    uploading: uploadLabel !== undefined,
    uploadLabel,
    dirty,
    editAuthors,
    editShowTitle,
    editTags,
    editTiers,
    editVisibility,
    initializeBody,
    flush,
    post,
    transitionTo,
    retry: () =>
      interrupted.current
        ? flush(false, "retry")
        : save.variables?.title === undefined
          ? flushSettings()
          : flush(),
    reauthenticating,
    cancelSignIn: () => setReauthenticating(false),
    resumeDraft: () => {
      setReauthenticating(false);
      void flush(false, "resume").catch(() => {});
    },
    saveError: save.error,
    blockedBy: save.error instanceof BlockedDraft ? save.error.reason : undefined,
    saving: save.isPending,
    showTitle,
    subject,
    subjectInvalid: invalidSubject(subject),
    stageSubject,
    stageTitle,
    stageBody,
    tags,
    ...access,
  };
}

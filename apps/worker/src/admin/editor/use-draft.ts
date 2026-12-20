import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  postListKey,
  postEditorUrl,
  writePost,
  type Canvas,
  type Post,
  type PostVisibility,
} from "./posts";

export type PendingImage = { src?: string; done: () => void };

const autosaveDelay = 3000;

function sameCanvas(before: Canvas, after: Canvas) {
  return (
    before.title === after.title &&
    before.lexical === after.lexical &&
    before.visibility === after.visibility
  );
}

export function usePostEditor(
  initial: Post | undefined,
  title: string,
  authorId: string | undefined,
) {
  const queryClient = useQueryClient();
  const savedPost = useRef(initial);
  const [post, setPost] = useState(initial);
  const [visibility, setVisibility] = useState(initial?.visibility ?? "public");
  const savedCanvas = useRef<Canvas>({ title, lexical: initial?.lexical ?? null, visibility });
  const liveCanvas = useRef<Canvas>(savedCanvas.current);
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef<Promise<Post | undefined> | undefined>(undefined);
  const savingAccess = useRef(false);
  const transition = useRef<Promise<Post> | undefined>(undefined);
  const images = useRef(new Set<PendingImage>());
  const idle = useRef(new Set<() => void>());
  const [uploading, setUploading] = useState(false);
  const startImage = useCallback(() => {
    const image: PendingImage = {
      done() {
        if (!images.current.delete(image) || images.current.size) return;
        setUploading(false);
        for (const resume of idle.current) resume();
        idle.current.clear();
      },
    };
    images.current.add(image);
    setUploading(true);
    return image;
  }, []);

  const [dirty, setDirty] = useState(false);
  const save = useMutation({
    mutationFn: (canvas: Partial<Canvas>) =>
      writePost(canvas, savedPost.current, savedPost.current?.status, authorId),
  });
  const changeStatus = useMutation({
    mutationFn: ({
      canvas,
      post,
      status,
    }: {
      canvas: Partial<Canvas>;
      post: Post;
      status: Post["status"];
    }) => writePost(canvas, post, status),
  });

  function stage(canvas: Canvas) {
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

  function editVisibility(value: PostVisibility) {
    setVisibility(value);
    stage({ ...liveCanvas.current, visibility: value });
    if (savedPost.current) void flushVisibility().catch(() => {});
  }

  function stageBody(lexical: string, sources: Set<string>) {
    stage({ ...liveCanvas.current, lexical });
    // The upload promise resolves before Koenig updates the node. Only release
    // the guard once this exact URL has entered the staged document.
    for (const image of images.current) {
      if (image.src && sources.has(image.src)) image.done();
    }
    if (savedPost.current?.status !== "published") schedule(autosaveDelay);
  }

  function schedule(delay: number) {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      void flush().catch(() => {});
    }, delay);
  }

  function flush(): Promise<Post | undefined> {
    window.clearTimeout(timer.current);
    if (images.current.size)
      return new Promise<void>((resolve) => idle.current.add(resolve)).then(flush);
    if (transition.current) return transition.current;
    if (pending.current && savingAccess.current) return pending.current.then(flush);
    if (!pending.current) {
      pending.current = saveChanges().finally(() => {
        pending.current = undefined;
      });
    }
    return pending.current;
  }

  async function flushVisibility(): Promise<Post | undefined> {
    if (transition.current) return transition.current;
    if (savedPost.current?.status !== "published") return flush();
    if (pending.current) {
      await pending.current;
      return flushVisibility();
    }
    if (liveCanvas.current.visibility === savedCanvas.current.visibility) return savedPost.current;
    const visibility = liveCanvas.current.visibility;
    // Changing access is immediate, while canvas edits to a published post wait for Update.
    savingAccess.current = true;
    pending.current = save
      .mutateAsync({ visibility })
      .then((post) => {
        acknowledge(post, { ...savedCanvas.current, visibility });
        return post;
      })
      .finally(() => {
        pending.current = undefined;
        savingAccess.current = false;
      });
    return pending.current;
  }

  async function saveChanges() {
    while (!images.current.size && !sameCanvas(liveCanvas.current, savedCanvas.current)) {
      const snapshot = liveCanvas.current;
      const post = await save.mutateAsync({
        ...snapshot,
        visibility:
          snapshot.visibility !== savedCanvas.current.visibility ? snapshot.visibility : undefined,
      });
      if (!savedPost.current && location.hash === postEditorUrl()) {
        history.replaceState(history.state, "", postEditorUrl(post.id));
      }
      acknowledge(post, snapshot);
      if (post.status === "published") break;
    }
    return savedPost.current;
  }

  function acknowledge(post: Post, canvas: Canvas) {
    savedPost.current = post;
    setPost(post);
    savedCanvas.current = canvas;
    setDirty(!sameCanvas(liveCanvas.current, canvas));
    void queryClient.invalidateQueries({ queryKey: postListKey });
  }

  function transitionTo(status: Post["status"]) {
    if (images.current.size)
      return Promise.reject(new Error("Wait for the image upload to finish."));
    if (!transition.current) {
      const previousSave = status === "published" ? flush() : Promise.resolve(pending.current);
      transition.current = previousSave
        .then(async () => {
          if (images.current.size) throw new Error("Wait for the image upload to finish.");
          const post = savedPost.current;
          if (!post) throw new Error("Add a title or body before publishing.");
          if (post.status === status) throw new Error("This post's status has already changed.");
          const canvas = liveCanvas.current;
          // Koenig can normalize an imported document when opening it. An
          // untouched field must survive withdrawal byte-for-byte.
          const baseline = savedCanvas.current;
          const result = await changeStatus.mutateAsync({
            canvas: {
              title: canvas.title !== baseline.title ? canvas.title : undefined,
              lexical: canvas.lexical !== baseline.lexical ? canvas.lexical : undefined,
              visibility: canvas.visibility !== baseline.visibility ? canvas.visibility : undefined,
            },
            post,
            status,
          });
          save.reset();
          acknowledge(result, canvas);
          return result;
        })
        .finally(() => {
          transition.current = undefined;
        });
    }
    return transition.current;
  }

  async function beforeNavigation(): Promise<Post | undefined> {
    while (images.current.size) await new Promise<void>((resolve) => idle.current.add(resolve));
    if (savedPost.current?.status !== "published" && !transition.current) {
      const post = await flush();
      if (images.current.size) return beforeNavigation();
      return post;
    }
    await (transition.current ?? pending.current);
    if (!sameCanvas(liveCanvas.current, savedCanvas.current)) {
      throw new Error("This post has unsaved changes.");
    }
    return savedPost.current;
  }

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (images.current.size || !sameCanvas(liveCanvas.current, savedCanvas.current))
        event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener("beforeunload", warn);
    };
  }, []);

  return {
    beforeNavigation,
    startImage,
    uploading,
    dirty,
    editVisibility,
    initializeBody,
    flush,
    post,
    transitionTo,
    retry: () => (save.variables?.title === undefined ? flushVisibility() : flush()),
    saveError: save.error,
    saving: save.isPending,
    stageTitle,
    stageBody,
    visibility,
  };
}

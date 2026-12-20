import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { postListKey, postEditorUrl, writePost, type Canvas, type Post } from "./posts";

export type PendingImage = { src?: string; done: () => void };

const autosaveDelay = 3000;

function sameCanvas(before: Canvas, after: Canvas) {
  return before.title === after.title && before.lexical === after.lexical;
}

export function usePostEditor(initial: Post | undefined, title: string) {
  const queryClient = useQueryClient();
  const savedPost = useRef(initial);
  const savedCanvas = useRef<Canvas>({ title, lexical: initial?.lexical ?? null });
  const liveCanvas = useRef<Canvas>(savedCanvas.current);
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef<Promise<Post | undefined> | undefined>(undefined);
  const publishing = useRef<Promise<Post> | undefined>(undefined);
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
    mutationFn: (canvas: Canvas) => writePost(canvas, savedPost.current),
  });
  const publishPost = useMutation({
    mutationFn: ({ canvas, post }: { canvas: Canvas; post: Post }) =>
      writePost(canvas, post, "published"),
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
    if (publishing.current) return publishing.current;
    if (!pending.current) {
      pending.current = saveChanges().finally(() => {
        pending.current = undefined;
      });
    }
    return pending.current;
  }

  async function saveChanges() {
    while (!images.current.size && !sameCanvas(liveCanvas.current, savedCanvas.current)) {
      const snapshot = liveCanvas.current;
      const post = await save.mutateAsync(snapshot);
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
    savedCanvas.current = canvas;
    setDirty(!sameCanvas(liveCanvas.current, canvas));
    void queryClient.invalidateQueries({ queryKey: postListKey });
  }

  function publish() {
    if (images.current.size)
      return Promise.reject(new Error("Wait for the image upload to finish."));
    if (!publishing.current) {
      const draftSave = flush();
      publishing.current = draftSave
        .then(async (post) => {
          if (images.current.size) throw new Error("Wait for the image upload to finish.");
          if (!post) throw new Error("Add a title or body before publishing.");
          if (post.status !== "draft") throw new Error("This post is already published.");
          const canvas = liveCanvas.current;
          const result = await publishPost.mutateAsync({ canvas, post });
          acknowledge(result, canvas);
          return result;
        })
        .finally(() => {
          publishing.current = undefined;
        });
    }
    return publishing.current;
  }

  async function beforeNavigation(): Promise<Post | undefined> {
    while (images.current.size) await new Promise<void>((resolve) => idle.current.add(resolve));
    if (savedPost.current?.status !== "published" && !publishing.current) {
      const post = await flush();
      if (images.current.size) return beforeNavigation();
      return post;
    }
    await (publishing.current ?? pending.current);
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
    initializeBody,
    flush,
    post: savedPost.current,
    publish,
    saveError: save.error,
    saving: save.isPending,
    stageTitle,
    stageBody,
  };
}

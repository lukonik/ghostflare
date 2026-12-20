import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { draftListKey, postEditorUrl, writeDraft, type Canvas, type Draft } from "./posts";

const autosaveDelay = 3000;

function sameCanvas(before: Canvas, after: Canvas) {
  return before.title === after.title && before.lexical === after.lexical;
}

export function useDraft(initial: Draft | undefined, title: string) {
  const queryClient = useQueryClient();
  const savedPost = useRef(initial);
  const savedCanvas = useRef<Canvas>({ title, lexical: initial?.lexical ?? null });
  const liveCanvas = useRef<Canvas>(savedCanvas.current);
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef<Promise<Draft | undefined> | undefined>(undefined);
  const save = useMutation({
    mutationFn: (canvas: Canvas) => writeDraft(canvas, savedPost.current),
  });

  function initializeBody(lexical: string) {
    // Lexical may normalize the loaded document. That is the editing baseline.
    savedCanvas.current = { ...savedCanvas.current, lexical };
    liveCanvas.current = { ...liveCanvas.current, lexical };
  }

  function stageTitle(value: string) {
    liveCanvas.current = { ...liveCanvas.current, title: value.trim() };
  }

  function stageBody(lexical: string) {
    liveCanvas.current = { ...liveCanvas.current, lexical };
    schedule(autosaveDelay);
  }

  function schedule(delay: number) {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      void flush().catch(() => {});
    }, delay);
  }

  function flush(): Promise<Draft | undefined> {
    window.clearTimeout(timer.current);
    if (!pending.current) {
      pending.current = saveChanges().finally(() => {
        pending.current = undefined;
      });
    }
    return pending.current;
  }

  async function saveChanges() {
    while (!sameCanvas(liveCanvas.current, savedCanvas.current)) {
      const snapshot = liveCanvas.current;
      const post = await save.mutateAsync(snapshot);
      if (!savedPost.current && location.hash === postEditorUrl()) {
        history.replaceState(history.state, "", postEditorUrl(post.id));
      }
      savedPost.current = post;
      savedCanvas.current = snapshot;
      void queryClient.invalidateQueries({ queryKey: draftListKey });
    }
    return savedPost.current;
  }

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!sameCanvas(liveCanvas.current, savedCanvas.current)) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener("beforeunload", warn);
    };
  }, []);

  return {
    initializeBody,
    flush,
    hasSaved: Boolean(savedPost.current) || save.isSuccess,
    saveError: save.error,
    saving: save.isPending,
    stageTitle,
    stageBody,
  };
}

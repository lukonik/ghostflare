import { useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { ChevronsUpDown, Plus, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import {
  browseTags,
  isInternalTag,
  tagKey,
  tagsKey,
  type SelectedTag,
  type Tag,
} from "../tags/api";

function sameTag(a: SelectedTag, b: SelectedTag) {
  return a.id && b.id ? a.id === b.id : a.name.toLowerCase() === b.name.toLowerCase();
}

async function loadTagChoices(signal: AbortSignal) {
  const tags = new Map<string, Tag>();
  for (let page = 1; ; page++) {
    signal.throwIfAborted();
    const result = await browseTags(page);
    for (const tag of result.tags) tags.set(tag.id, tag);
    const next = result.meta?.pagination.next;
    if (!next) return [...tags.values()];
    if (next !== page + 1) throw new Error("The tags list returned an invalid page.");
  }
}

export function TagPicker({
  selected,
  disabled,
  onChange,
}: {
  selected: readonly SelectedTag[];
  disabled: boolean;
  onChange: (tags: readonly SelectedTag[]) => void;
}) {
  const id = useId();
  const listId = id + "-list";
  const input = useRef<HTMLInputElement>(null);
  const press = useRef<{ index: number; x: number; y: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [target, setTarget] = useState<number>();
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const [search, setSearch] = useState("");
  const [highlight, setHighlight] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const query = useQuery({
    queryKey: [...tagsKey, "picker"],
    enabled: opened,
    queryFn: ({ signal }) => loadTagChoices(signal),
  });
  const term = search.trim();
  const needle = term.toLowerCase();
  const choices: SelectedTag[] = (query.data ?? [])
    .filter(
      (tag) =>
        tag.name.toLowerCase().includes(needle) && !selected.some((chip) => sameTag(chip, tag)),
    )
    .sort(
      (a, b) =>
        rank(a.name) - rank(b.name) ||
        a.name.localeCompare(b.name, undefined, { ignorePunctuation: true }),
    );
  if (
    term &&
    !query.isError &&
    !query.isFetching &&
    !term.startsWith(",") &&
    ![...(query.data ?? []), ...selected].some((tag) => tag.name.toLowerCase() === needle)
  ) {
    choices.push({ name: term });
  }
  const active = Math.min(highlight, choices.length - 1);

  function rank(name: string) {
    const lower = name.toLowerCase();
    return lower === needle ? 0 : lower.startsWith(needle) ? 1 : 2;
  }

  function reveal() {
    setOpened(true);
    setOpen(true);
  }

  function choose(tag: SelectedTag) {
    onChange([...selected, tag]);
    setSearch("");
    setHighlight(0);
    input.current?.focus();
  }

  function remove(index: number) {
    input.current?.focus();
    onChange(selected.filter((_, position) => position !== index));
  }

  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= selected.length) return;
    const next = [...selected];
    const [tag] = next.splice(from, 1);
    next.splice(to, 0, tag);
    onChange(next);
    setAnnouncement(`${tag.name} moved to position ${to + 1} of ${next.length}.`);
  }

  return (
    <div
      data-testid="settings-tags-field"
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
          setSearch("");
          setHighlight(0);
        }
      }}
    >
      <label htmlFor={id} className="mb-2 block text-sm font-semibold">
        Tags
      </label>
      <p id={id + "-reorder"} className="sr-only">
        Use Alt and arrow keys to reorder tags.
      </p>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <div className="flex flex-wrap items-center gap-1 rounded-lg border border-black/10 bg-white p-1 focus-within:border-gray-500">
        {selected.map((tag, index) => (
          <Button
            key={tagKey(tag)}
            type="button"
            data-testid="settings-tags-token"
            data-tag-position={index}
            aria-label={`Remove ${tag.name}`}
            aria-describedby={id + "-reorder"}
            title={tag.slug}
            disabled={disabled}
            className={`flex max-w-full touch-none items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] font-medium hover:border-gray-500 disabled:opacity-50 ${isInternalTag(tag) ? "border-gray-200 bg-gray-50 text-gray-700" : "border-transparent bg-black/5"} ${target === index ? "ring-1 ring-gray-500" : ""}`}
            onClick={(event) => {
              if (!suppressClick.current || event.detail === 0) remove(index);
              suppressClick.current = false;
            }}
            onKeyDown={(event) => {
              if (!event.altKey) return;
              const offset = ["ArrowLeft", "ArrowUp"].includes(event.key)
                ? -1
                : ["ArrowRight", "ArrowDown"].includes(event.key)
                  ? 1
                  : 0;
              if (offset) {
                event.preventDefault();
                move(index, index + offset);
              }
            }}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              suppressClick.current = false;
              press.current = { index, x: event.clientX, y: event.clientY, moved: false };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              const drag = press.current;
              if (drag?.index !== index) return;
              if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4)
                return;
              drag.moved = true;
              setTarget(chipAt(event.clientX, event.clientY));
            }}
            onPointerUp={(event) => {
              const drag = press.current;
              if (drag?.index !== index) return;
              press.current = null;
              setTarget(undefined);
              if (!drag.moved) return;
              suppressClick.current = true;
              move(index, chipAt(event.clientX, event.clientY) ?? index);
            }}
            onLostPointerCapture={() => {
              press.current = null;
              setTarget(undefined);
            }}
          >
            <span className="min-w-0 break-all">{tag.name}</span>
            <X size={12} aria-hidden className="shrink-0" />
          </Button>
        ))}
        <div className="relative flex min-w-32 flex-1 items-center">
          <input
            ref={input}
            id={id}
            value={search}
            data-testid="settings-tags-input"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            aria-activedescendant={open && active >= 0 ? listId + "-" + active : undefined}
            placeholder="Select or enter tags..."
            maxLength={191}
            disabled={disabled}
            autoComplete="off"
            className="w-full bg-transparent px-1 py-1 pr-5 text-sm outline-none"
            onClick={reveal}
            onChange={(event) => {
              setSearch(event.target.value);
              setHighlight(0);
              reveal();
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape" && open) {
                event.preventDefault();
                setOpen(false);
              } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                reveal();
                if (open && choices.length) {
                  const direction = event.key === "ArrowDown" ? 1 : -1;
                  const next = (active + direction + choices.length) % choices.length;
                  setHighlight(next);
                  document
                    .getElementById(listId + "-" + next)
                    ?.scrollIntoView({ block: "nearest" });
                }
              } else if (
                open &&
                active >= 0 &&
                (event.key === "Enter" || (event.key === "Tab" && !event.shiftKey && term))
              ) {
                if (event.key === "Enter") event.preventDefault();
                choose(choices[active]);
              } else if (event.key === "Backspace" && !search && selected.length) {
                event.preventDefault();
                remove(selected.length - 1);
              }
            }}
          />
          <ChevronsUpDown
            size={12}
            className="pointer-events-none absolute right-1 text-gray-500"
            aria-hidden
          />
        </div>
      </div>
      {open && (
        <div className="absolute inset-x-0 z-10 mt-1 max-h-60 overflow-auto rounded-md border border-gray-200 bg-white p-1 shadow-md">
          {query.isError && (
            <div role="alert" className="px-2 py-1 text-sm text-red-700">
              Error loading tags.{" "}
              <Button type="button" className="underline" onClick={() => void query.refetch()}>
                Retry
              </Button>
            </div>
          )}
          <div id={listId} role="listbox" aria-label="Tags" data-testid="settings-tags-list">
            {choices.map((tag, index) => (
              <div
                id={listId + "-" + index}
                key={tagKey(tag)}
                role="option"
                title={tag.slug}
                aria-selected={active === index}
                className="flex cursor-pointer items-start gap-1.5 rounded px-2 py-1.5 text-sm break-all aria-selected:bg-gray-100"
                onMouseEnter={() => setHighlight(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(tag)}
              >
                {tag.id ? (
                  <span>{tag.name}</span>
                ) : (
                  <>
                    <Plus size={15} className="mt-0.5 shrink-0" aria-hidden />
                    <span>Create “{tag.name}”</span>
                  </>
                )}
              </div>
            ))}
          </div>
          {!query.isError && !choices.length && (
            <p role="status" className="px-2 py-1.5 text-sm text-gray-500">
              {query.isFetching ? "Loading tags…" : "No tags found"}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function chipAt(x: number, y: number) {
  const position = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-tag-position]")
    ?.dataset.tagPosition;
  return position === undefined ? undefined : Number(position);
}

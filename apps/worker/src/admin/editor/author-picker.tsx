import { useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { ChevronDown, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { getAdmin } from "../api";
import type { PostAuthor } from "./content";
import { authorsRequired } from "./use-draft";

interface AuthorChoice extends PostAuthor {
  slug: string;
}

async function browseAuthors(signal: AbortSignal) {
  const authors = new Map<string, AuthorChoice>();
  for (let page = 1; ; page++) {
    signal.throwIfAborted();
    const params = new URLSearchParams({
      include: "count.posts",
      limit: "all",
      order: "count.posts desc, name asc",
      page: String(page),
    });
    const result = await getAdmin<{
      users: AuthorChoice[];
      meta: { pagination: { next: number | null } };
    }>("users/?" + params);
    for (const person of result.users) authors.set(person.id, person);
    const next = result.meta.pagination.next;
    if (next === null) return [...authors.values()];
    if (next !== page + 1) throw new Error("The staff directory returned an invalid page.");
  }
}

function fold(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function authorName({ id, name, email }: PostAuthor) {
  return name || email || id;
}

export function AuthorPicker({
  selected,
  disabled,
  onChange,
}: {
  selected: readonly PostAuthor[];
  disabled: boolean;
  onChange: (authors: readonly PostAuthor[]) => void;
}) {
  const id = useId();
  const listId = id + "-list";
  const helpId = id + "-reorder";
  const errorId = id + "-error";
  const invalid = selected.length === 0;
  const field = useRef<HTMLDivElement>(null);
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
    queryKey: ["admin", "author-choices"],
    enabled: opened,
    queryFn: ({ signal }) => browseAuthors(signal),
  });
  const term = search.trim();
  const needle = fold(term);
  const choices = (query.data ?? []).filter(
    (person) =>
      !selected.some(({ id }) => id === person.id) &&
      [person.name, person.slug, person.email].some((value) => fold(value ?? "").includes(needle)),
  );
  const active = Math.min(highlight, choices.length - 1);
  const visible = open && !disabled;

  function reveal() {
    setOpened(true);
    setOpen(true);
  }

  function choose(person: AuthorChoice) {
    onChange([...selected, person]);
    setSearch("");
    setHighlight(0);
  }

  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= selected.length) return;
    const next = [...selected];
    const [author] = next.splice(from, 1);
    next.splice(to, 0, author);
    onChange(next);
    setAnnouncement(
      authorName(author) + " moved to position " + (to + 1) + " of " + next.length + ".",
    );
  }

  function chipAt(x: number, y: number) {
    const chip = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-author-position]");
    if (!chip || !field.current?.contains(chip)) return;
    return Number(chip.dataset.authorPosition);
  }

  useEffect(() => {
    if (!visible) return;
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !field.current?.contains(event.target)) {
        setOpen(false);
        setSearch("");
        setHighlight(0);
      }
    };
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [visible]);

  return (
    <div
      ref={field}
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
        Authors
      </label>
      <p id={helpId} className="sr-only">
        Use Alt and arrow keys to reorder authors.
      </p>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <div
        data-testid="settings-authors-picker"
        className="relative flex min-h-8 cursor-text flex-wrap items-center gap-1 rounded-lg border border-black/10 bg-white p-0.75 pr-8 focus-within:border-gray-500"
        onClick={() => {
          if (disabled) return;
          input.current?.focus();
          reveal();
        }}
      >
        {selected.map((author, index) => (
          <Button
            key={author.id}
            type="button"
            data-testid="settings-author-chip"
            data-author-position={index}
            aria-label={"Remove " + authorName(author)}
            aria-describedby={helpId}
            title={author.email}
            disabled={disabled}
            className={
              "flex min-h-6 max-w-full cursor-pointer touch-none items-start gap-1 rounded-xl border border-transparent bg-black/8 px-2 py-0.75 pr-1.5 text-left text-xs leading-4 font-semibold hover:border-gray-500 disabled:opacity-50 " +
              (target === index ? "ring-1 ring-gray-500" : "")
            }
            onClick={(event) => {
              event.stopPropagation();
              if (!suppressClick.current || event.detail === 0) {
                input.current?.focus();
                onChange(selected.filter(({ id }) => id !== author.id));
              }
              suppressClick.current = false;
            }}
            onKeyDown={(event) => {
              if (!event.altKey) return;
              if (["ArrowLeft", "ArrowUp"].includes(event.key)) {
                event.preventDefault();
                move(index, index - 1);
              } else if (["ArrowRight", "ArrowDown"].includes(event.key)) {
                event.preventDefault();
                move(index, index + 1);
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
            <span className="min-w-0 [overflow-wrap:anywhere]">{authorName(author)}</span>
            <X size={12} aria-hidden className="mt-0.5 shrink-0" />
          </Button>
        ))}
        <input
          ref={input}
          id={id}
          data-testid="settings-authors-input"
          value={search}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={visible}
          aria-invalid={invalid}
          aria-describedby={invalid ? errorId : undefined}
          aria-controls={visible ? listId : undefined}
          aria-activedescendant={visible && active >= 0 ? listId + "-" + active : undefined}
          placeholder={selected.length ? undefined : "Select authors..."}
          disabled={disabled}
          autoComplete="off"
          className="h-5 min-w-20 flex-1 bg-transparent px-2 text-sm outline-none"
          onChange={(event) => {
            setSearch(event.target.value);
            setHighlight(0);
            reveal();
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
            if (event.key === "Escape" && visible) {
              event.preventDefault();
              setOpen(false);
            } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              reveal();
              if (visible && choices.length) {
                const direction = event.key === "ArrowDown" ? 1 : -1;
                const next = (active + direction + choices.length) % choices.length;
                setHighlight(next);
                document.getElementById(listId + "-" + next)?.scrollIntoView({ block: "nearest" });
              }
            } else if (
              visible &&
              active >= 0 &&
              (event.key === "Enter" || (event.key === "Tab" && term))
            ) {
              event.preventDefault();
              choose(choices[active]);
            } else if (event.key === "Backspace" && !search && selected.length) {
              event.preventDefault();
              onChange(selected.slice(0, -1));
              reveal();
            }
          }}
        />
        <ChevronDown
          size={14}
          className="pointer-events-none absolute top-2 right-2 text-gray-500"
          aria-hidden
        />
      </div>
      {visible && (
        <div className="absolute inset-x-0 z-10 mt-1 max-h-60 overflow-auto rounded-md border border-gray-200 bg-white p-1 shadow-md">
          {query.isError && (
            <div role="alert" className="px-2 py-1 text-sm text-red-700">
              Couldn’t load authors.{" "}
              <Button
                type="button"
                className="underline"
                onClick={() => {
                  input.current?.focus();
                  void query.refetch();
                }}
              >
                Retry
              </Button>
            </div>
          )}
          <div id={listId} role="listbox" aria-label="Authors" data-testid="settings-authors-list">
            {choices.map((person, index) => (
              <div
                id={listId + "-" + index}
                key={person.id}
                role="option"
                title={person.email}
                aria-selected={false}
                data-highlighted={index === active}
                className="cursor-pointer rounded px-2 py-1.5 text-sm [overflow-wrap:anywhere] data-[highlighted=true]:bg-gray-100"
                onMouseEnter={() => setHighlight(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(person)}
              >
                {authorName(person)}
              </div>
            ))}
          </div>
          {!query.isError && !choices.length && (
            <p role="status" className="px-2 py-1.5 text-sm text-gray-500">
              {query.isFetching ? "Loading authors..." : "No authors found"}
            </p>
          )}
        </div>
      )}
      {invalid && (
        <p id={errorId} data-testid="settings-authors-error" className="mt-2 text-sm text-red-700">
          {authorsRequired}
        </p>
      )}
    </div>
  );
}

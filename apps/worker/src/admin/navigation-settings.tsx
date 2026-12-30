import { useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
  DialogViewport,
} from "@ui-sdk/react/dialog";
import { Input } from "@ui-sdk/react/input";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Menu, Plus, Trash2, X } from "lucide-react";
import { useEffect, useId, useState, type RefObject } from "react";
import { getAdmin } from "./api";

export interface NavigationItem {
  label: string;
  url: string;
  icon?: string;
  visibility?: string;
}

export type NavigationKey = "navigation" | "secondary_navigation";
type Menus = Record<NavigationKey, NavigationItem[]>;
type Row = { id: string; item: NavigationItem };
type MenuDraft = { rows: Row[]; newItem: NavigationItem };
type Errors = Record<string, Partial<Record<"label" | "url", string>>>;
type Suggestion = { title: string; url: string; description?: string };
type PageSuggestion = Suggestion & { status: string };
type Suggestions = { pages: Suggestion[]; posts: Suggestion[]; load: () => void };

export function pageSuggestions(pages: PageSuggestion[], base: URL) {
  return pages.flatMap(({ title, url, status }) => {
    if (status !== "published" || !url) return [];
    const parsed = URL.parse(url);
    if (
      !parsed ||
      parsed.username ||
      parsed.password ||
      parsed.origin !== base.origin ||
      !parsed.pathname.startsWith(base.pathname) ||
      parsed.pathname.startsWith("//") ||
      parsed.pathname.endsWith("/404/")
    )
      return [];
    return [{ title, url, description: parsed.pathname + parsed.search + parsed.hash }];
  });
}

const menus = [
  ["navigation", "Primary"],
  ["secondary_navigation", "Secondary"],
] as const;
const blank = { label: "", url: "" };
const isStarted = (item: NavigationItem) => Boolean(item.label.trim() || item.url);
const drafts = (items: NavigationItem[], key: NavigationKey): MenuDraft => ({
  rows: items.map((item, index) => ({ id: key + "-" + index, item })),
  newItem: blank,
});
const serialize = (items: NavigationItem[]) => JSON.stringify(items);

function validate(item: NavigationItem) {
  const errors: Errors[string] = {};
  if (!item.label.trim() && !item.icon?.trim()) errors.label = "You must specify a label or icon";
  if (!/^(\/|#|[a-zA-Z0-9-]+:)/.test(item.url) || /\s/.test(item.url)) {
    errors.url = "You must specify a valid URL or relative path";
  }
  return errors;
}

// Mirror the saved and display values from Ghost's format-url.ts. Keep same-site
// links relative on disk, keep anchor and protocol-relative links as entered, and
// avoid reformatting the displayed field mid-keystroke.
function formatUrl(raw: string, baseUrl: string) {
  let url = raw.trim();
  if (!raw) return { url: "", display: "" };
  if (!url) return { url: "/", display: baseUrl };
  if (/^[^\s@/:#?]+@[^\s@/:#?]+\.[^\s@/:#?]+$/.test(url)) url = "mailto:" + url;
  if (/^(#|\/\/)/.test(url) || !/^(\/|\?|[a-zA-Z0-9-]+:)/.test(url)) {
    return { url, display: url };
  }

  const base = new URL(baseUrl);
  let parsed: URL;
  try {
    parsed = new URL(url, base);
  } catch {
    return { url, display: url };
  }
  const isSiteRoot = parsed.pathname + "/" === base.pathname;
  if (parsed.host === base.host && (isSiteRoot || parsed.pathname.startsWith(base.pathname))) {
    url = url
      .replace(/^[a-zA-Z0-9-]+:/, "")
      .replace(/^\/\//, "")
      .replace(base.host, "");
    url = isSiteRoot ? "/" + parsed.search + parsed.hash : url.replace(base.pathname, "");
    if (!url.startsWith("/")) url = "/" + url;
  }
  if (["http:", "https:"].includes(parsed.protocol) && !url.endsWith("/") && !/[.#?]/.test(url)) {
    url += "/";
  }
  // Force relative values to stay paths, including paths whose first segment
  // looks like a scheme (for example /https://example.com).
  const displayUrl = url.startsWith("/") ? "./" + url.slice(1) : url;
  return { url, display: new URL(displayUrl, base).href };
}

export function useSettingsSaveShortcut(isActive: boolean, save: () => void) {
  useEffect(() => {
    if (!isActive) return;
    const handleKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isActive, save]);
}

export function NavigationSettings({
  values,
  baseUrl,
  isSaving,
  confirmOpen,
  saveError,
  finalFocus,
  onDirtyChange,
  onClose,
  onSave,
}: {
  values: Menus;
  baseUrl: string;
  isSaving: boolean;
  confirmOpen: boolean;
  saveError?: string;
  finalFocus: RefObject<HTMLButtonElement | null>;
  onDirtyChange: (dirty: boolean) => void;
  onClose: () => void;
  onSave: (settings: { key: NavigationKey; value: string }[]) => Promise<void>;
}) {
  const [tab, setTab] = useState<NavigationKey>("navigation");
  const [saved] = useState<Menus>(() => ({
    navigation: values.navigation,
    secondary_navigation: values.secondary_navigation,
  }));
  const [draft, setDraft] = useState(() => ({
    navigation: drafts(saved.navigation, "navigation"),
    secondary_navigation: drafts(saved.secondary_navigation, "secondary_navigation"),
  }));
  const [errors, setErrors] = useState<Errors>({});
  const [loadSuggestions, setLoadSuggestions] = useState(false);
  // Keep both listings local to the open editor. A page can be unpublished between visits.
  const listing = {
    enabled: loadSuggestions,
    refetchOnWindowFocus: false,
    retry: false,
    gcTime: 0,
  };
  const pages = useQuery({
    ...listing,
    queryKey: ["admin", "publication", "navigation-pages"],
    queryFn: ({ signal }) =>
      getAdmin<{ pages: PageSuggestion[] }>(
        "pages/?filter=status:published&limit=100&fields=title,url,status",
        signal,
      ),
  });
  const posts = useQuery({
    ...listing,
    queryKey: ["admin", "publication", "navigation-posts"],
    queryFn: ({ signal }) =>
      getAdmin<{ posts: Suggestion[] }>("posts/?filter=status:published&limit=100", signal),
  });
  const siteUrl = new URL(baseUrl);
  if (!siteUrl.pathname.endsWith("/")) siteUrl.pathname += "/";
  // Pages precede Posts. Inserting them under an active keyboard selection would change Enter.
  const ready = loadSuggestions && !pages.isFetching && !posts.isFetching;
  const suggestedPages = ready && pages.isSuccess ? pageSuggestions(pages.data.pages, siteUrl) : [];
  const suggestedPosts = ready && posts.isSuccess ? posts.data.posts : [];
  const dirty = menus.some(([key]) => {
    const current = draft[key];
    return (
      isStarted(current.newItem) ||
      serialize(current.rows.map(({ item }) => item)) !== serialize(saved[key])
    );
  });

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  function save() {
    if (isSaving || confirmOpen) return;
    let invalidMenu: NavigationKey | undefined;
    const nextErrors: Errors = {};
    const settings = menus.flatMap(([key]) => {
      const { rows, newItem } = draft[key];
      const all = isStarted(newItem) ? [...rows, { id: key + "-new", item: newItem }] : rows;
      for (const { id, item } of all) {
        const error = validate(item);
        if (Object.keys(error).length) {
          nextErrors[id] = error;
          invalidMenu ??= key;
        }
      }
      const value = serialize(all.map(({ item }) => ({ ...item, label: item.label.trim() })));
      return value === serialize(saved[key]) ? [] : [{ key, value }];
    });
    setErrors(nextErrors);
    if (invalidMenu) {
      setTab(invalidMenu);
      return;
    }
    void onSave(settings);
  }

  useSettingsSaveShortcut(!isSaving && !confirmOpen, save);

  function changeMenu(key: NavigationKey, update: (current: MenuDraft) => MenuDraft) {
    setDraft((current) => ({ ...current, [key]: update(current[key]) }));
  }

  function add(key: NavigationKey) {
    const { newItem } = draft[key];
    const error = validate(newItem);
    setErrors((current) => ({ ...current, [key + "-new"]: error }));
    if (Object.keys(error).length) return;
    const id = key + "-" + crypto.randomUUID();
    changeMenu(key, (menu) => ({
      rows: [...menu.rows, { id, item: { url: newItem.url, label: newItem.label.trim() } }],
      newItem: blank,
    }));
  }

  function changeItem(key: NavigationKey, id: string, field: "label" | "url", value: string) {
    setErrors((current) => ({ ...current, [id]: { ...current[id], [field]: undefined } }));
    changeMenu(key, (menu) =>
      id === key + "-new"
        ? { ...menu, newItem: { ...menu.newItem, [field]: value } }
        : {
            ...menu,
            rows: menu.rows.map((row) =>
              row.id === id ? { ...row, item: { ...row.item, [field]: value } } : row,
            ),
          },
    );
  }

  function move(key: NavigationKey, from: string, target: string) {
    if (from === target) return;
    changeMenu(key, (menu) => {
      const fromIndex = menu.rows.findIndex(({ id }) => id === from);
      const toIndex = menu.rows.findIndex(({ id }) => id === target);
      if (fromIndex < 0 || toIndex < 0) return menu;
      const rows = [...menu.rows];
      const [row] = rows.splice(fromIndex, 1);
      rows.splice(toIndex, 0, row);
      return { ...menu, rows };
    });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isSaving && !confirmOpen) onClose();
      }}
    >
      <DialogBackdrop className="fixed inset-0 z-20 bg-black/12 backdrop-blur-[3px]" />
      <DialogViewport className="fixed inset-0 z-20 grid justify-items-center overflow-y-auto px-4 pt-[4vmin]">
        <DialogContent
          data-testid="navigation-modal"
          finalFocus={() => finalFocus.current}
          className="flex max-h-[92dvh] w-full max-w-[1020px] self-start flex-col rounded-lg bg-white shadow-[0_22px_45px_-14px_rgba(0,0,0,0.34)]"
        >
          <header className="flex items-center justify-between px-4 pt-7 sm:px-7">
            <DialogTitle className="text-[22px] leading-7 font-bold tracking-tight">
              Navigation
            </DialogTitle>
            <Button
              type="button"
              aria-label="Close modal"
              className="publication-icon publication-modal-close"
              disabled={isSaving}
              onClick={onClose}
            >
              <X size={18} aria-hidden />
            </Button>
          </header>
          <Tabs
            value={tab}
            onValueChange={(value) => {
              if (value) setTab(value);
            }}
            className="mt-5 min-h-0 overflow-y-auto px-4 sm:px-7"
          >
            <TabsList aria-label="Navigation menus" className="flex gap-5 border-b border-gray-200">
              {menus.map(([key, label]) => (
                <TabsTab key={key} value={key} className="staff-tab">
                  {label}
                </TabsTab>
              ))}
            </TabsList>
            {menus.map(([key]) => (
              <TabsPanel key={key} value={key}>
                <MenuRows
                  rows={draft[key].rows}
                  newRow={{ id: key + "-new", item: draft[key].newItem }}
                  errors={errors}
                  baseUrl={siteUrl.href}
                  suggestions={{
                    pages: suggestedPages,
                    posts: suggestedPosts,
                    load: () => setLoadSuggestions(true),
                  }}
                  disabled={isSaving}
                  add={() => add(key)}
                  changeItem={(id, field, value) => changeItem(key, id, field, value)}
                  remove={(id) =>
                    changeMenu(key, (menu) => ({
                      ...menu,
                      rows: menu.rows.filter((row) => row.id !== id),
                    }))
                  }
                  move={(from, target) => move(key, from, target)}
                />
              </TabsPanel>
            ))}
          </Tabs>
          {saveError && (
            <p role="alert" className="px-7 pt-3 text-sm text-red-700">
              {saveError}
            </p>
          )}
          <div className="flex justify-end gap-3 px-4 pt-12 pb-6 sm:px-7">
            <Button
              type="button"
              data-testid="cancel-modal"
              className="staff-button-outline"
              disabled={isSaving}
              onClick={onClose}
            >
              Close
            </Button>
            <Button
              type="button"
              data-testid="ok-modal"
              className="staff-button-primary"
              disabled={isSaving}
              onClick={save}
            >
              {isSaving ? "Saving..." : "Save"}
            </Button>
          </div>
        </DialogContent>
      </DialogViewport>
    </Dialog>
  );
}

function MenuRows({
  rows,
  newRow,
  errors,
  baseUrl,
  suggestions,
  disabled,
  add,
  changeItem,
  remove,
  move,
}: {
  rows: Row[];
  newRow: Row;
  errors: Errors;
  baseUrl: string;
  suggestions: Suggestions;
  disabled: boolean;
  add: () => void;
  changeItem: (id: string, field: "label" | "url", value: string) => void;
  remove: (id: string) => void;
  move: (from: string, target: string) => void;
}) {
  const [lifted, setLifted] = useState<{ from: string; target: string }>();
  const [announcement, setAnnouncement] = useState("");
  const instructionsId = useId();
  const position = (id: string) =>
    "position " + (rows.findIndex((row) => row.id === id) + 1) + " of " + rows.length;

  return (
    <div className="pt-2">
      <p id={instructionsId} className="sr-only">
        Press Space or Enter to pick up a link. Use Up and Down to move it, Space or Enter to drop
        it, or Escape to cancel.
      </p>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {rows.map((row) => {
        const name = row.item.label.trim() || "navigation item";
        return (
          <div
            key={row.id}
            data-navigation-row={row.id}
            className={lifted?.target === row.id ? "rounded bg-gray-100" : undefined}
          >
            <MenuRow
              row={row}
              errors={errors[row.id]}
              baseUrl={baseUrl}
              suggestions={suggestions}
              disabled={disabled}
              changeItem={changeItem}
              accept={undefined}
              handle={
                <Button
                  type="button"
                  className="publication-handle"
                  aria-label={"Reorder " + name}
                  aria-describedby={instructionsId}
                  aria-pressed={lifted?.from === row.id}
                  disabled={disabled}
                  onKeyDown={(event) => {
                    if (event.key === " " || event.key === "Enter") {
                      event.preventDefault();
                      if (lifted?.from === row.id) {
                        move(lifted.from, lifted.target);
                        setAnnouncement(name + " dropped at " + position(lifted.target) + ".");
                        setLifted(undefined);
                      } else {
                        setLifted({ from: row.id, target: row.id });
                        setAnnouncement("Picked up " + name + ", " + position(row.id) + ".");
                      }
                    } else if (lifted?.from === row.id && event.key === "Escape") {
                      event.preventDefault();
                      event.stopPropagation();
                      setLifted(undefined);
                      setAnnouncement("Moving cancelled.");
                    } else if (
                      lifted?.from === row.id &&
                      ["ArrowUp", "ArrowDown"].includes(event.key)
                    ) {
                      event.preventDefault();
                      const index = rows.findIndex(({ id }) => id === lifted.target);
                      const target = rows[index + (event.key === "ArrowUp" ? -1 : 1)]?.id;
                      if (target) {
                        setLifted({ ...lifted, target });
                        setAnnouncement(name + " moved to " + position(target) + ".");
                        document
                          .querySelector(`[data-navigation-row="${target}"]`)
                          ?.scrollIntoView({ block: "nearest" });
                      }
                    }
                  }}
                  onBlur={() => setLifted(undefined)}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    setLifted({ from: row.id, target: row.id });
                  }}
                  onPointerMove={(event) => {
                    if (!event.currentTarget.hasPointerCapture(event.pointerId) || !lifted) return;
                    const target = document
                      .elementFromPoint(event.clientX, event.clientY)
                      ?.closest<HTMLElement>("[data-navigation-row]")?.dataset.navigationRow;
                    if (target && target !== lifted.target) setLifted({ from: row.id, target });
                  }}
                  onPointerUp={(event) => {
                    const target = document
                      .elementFromPoint(event.clientX, event.clientY)
                      ?.closest<HTMLElement>("[data-navigation-row]")?.dataset.navigationRow;
                    if (event.currentTarget.hasPointerCapture(event.pointerId) && target)
                      move(row.id, target);
                    setLifted(undefined);
                  }}
                  onLostPointerCapture={() => setLifted(undefined)}
                >
                  <Menu size={16} aria-hidden />
                </Button>
              }
              action={
                <Button
                  type="button"
                  className="publication-icon"
                  aria-label="Delete navigation item"
                  disabled={disabled}
                  onClick={() => remove(row.id)}
                >
                  <Trash2 size={16} aria-hidden />
                </Button>
              }
            />
          </div>
        );
      })}
      <div className="mt-4 border-t border-gray-200 pt-5">
        <MenuRow
          row={newRow}
          errors={errors[newRow.id]}
          baseUrl={baseUrl}
          suggestions={suggestions}
          disabled={disabled}
          changeItem={changeItem}
          accept={add}
          handle={<Plus size={16} className="text-[#626d79]" aria-hidden />}
          action={
            <Button
              type="button"
              className="publication-icon"
              disabled={disabled}
              data-testid="add-button"
              aria-label="Add navigation item"
              onClick={add}
            >
              <Plus size={16} aria-hidden />
            </Button>
          }
        />
      </div>
    </div>
  );
}

function MenuRow({
  row: { id, item },
  errors,
  baseUrl,
  suggestions,
  disabled,
  changeItem,
  accept,
  handle,
  action,
}: {
  row: Row;
  errors: Errors[string] | undefined;
  baseUrl: string;
  suggestions: Suggestions;
  disabled: boolean;
  changeItem: (id: string, field: "label" | "url", value: string) => void;
  accept?: () => void;
  handle: React.ReactNode;
  action: React.ReactNode;
}) {
  return (
    <div
      data-testid={accept ? "new-navigation-item" : "navigation-item-editor"}
      className="grid grid-cols-[16px_minmax(0,3fr)_minmax(0,5fr)_40px] items-start gap-2 py-1.5 sm:gap-3"
    >
      <div className="flex h-[38px] items-center">{handle}</div>
      <div className="min-w-0">
        <label htmlFor={id + "-label"} className="sr-only">
          Label
        </label>
        <Input
          id={id + "-label"}
          className="publication-input publication-link-input"
          value={item.label}
          disabled={disabled}
          placeholder={accept ? "New item label" : undefined}
          aria-invalid={Boolean(errors?.label) || undefined}
          aria-describedby={errors?.label ? id + "-label-error" : undefined}
          onValueChange={(label) => changeItem(id, "label", label)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              accept?.();
            }
          }}
        />
        {errors?.label && (
          <p id={id + "-label-error"} role="alert" className="mt-1 text-xs text-red-700">
            {errors.label}
          </p>
        )}
      </div>
      <div className="min-w-0">
        <label htmlFor={id + "-url"} className="sr-only">
          URL
        </label>
        <NavigationUrl
          id={id + "-url"}
          url={item.url}
          baseUrl={baseUrl}
          suggestions={suggestions}
          disabled={disabled}
          error={errors?.url}
          onChange={(url) => changeItem(id, "url", url)}
          accept={accept}
        />
        {errors?.url && (
          <p id={id + "-url-error"} role="alert" className="mt-1 text-xs text-red-700">
            {errors.url}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

function NavigationUrl({
  id,
  url,
  baseUrl,
  suggestions,
  disabled,
  error,
  onChange,
  accept,
}: {
  id: string;
  url: string;
  baseUrl: string;
  suggestions: Suggestions;
  disabled: boolean;
  error?: string;
  onChange: (url: string) => void;
  accept?: () => void;
}) {
  const [typing, setTyping] = useState<string>();
  const [term, setTerm] = useState<string>();
  const [active, setActive] = useState(-1);
  const value = typing ?? formatUrl(url, baseUrl).display;
  const matches = ({ title, url }: Suggestion) => {
    const needle = term?.toLowerCase() ?? "";
    const path = URL.parse(url)?.pathname ?? url;
    const pathNeedle = URL.parse(needle)?.pathname ?? needle;
    return title.toLowerCase().includes(needle) || path.toLowerCase().includes(pathNeedle);
  };
  const groups: [string, Suggestion[]][] = [
    [
      "Links",
      [
        { title: "Homepage", url: baseUrl },
        { title: "Free signup", url: "#/portal/signup/free" },
      ].filter(matches),
    ],
    ["Pages", suggestions.pages.filter(matches).slice(0, 5)],
    ["Posts", suggestions.posts.filter(matches).slice(0, 5)],
  ];
  const options = groups.flatMap(([, items]) => items);
  const open = term !== undefined && options.length > 0 && !disabled;
  const listId = id + "-suggestions";
  const optionId = (index: number) => listId + "-" + index;

  function show(text: string) {
    suggestions.load();
    setTerm(text);
    setActive(-1);
  }

  function close() {
    setTyping(undefined);
    setTerm(undefined);
    setActive(-1);
  }

  function select(option: Suggestion) {
    onChange(formatUrl(option.url, baseUrl).url);
    close();
  }

  return (
    <>
      <Input
        id={id}
        className="publication-input publication-link-input"
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && options[active] ? optionId(active) : undefined}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={error ? id + "-error" : undefined}
        disabled={disabled}
        value={value}
        onFocus={() => {
          if (!value) show("");
        }}
        onValueChange={(text) => {
          setTyping(text);
          onChange(formatUrl(text, baseUrl).url);
          show(text);
        }}
        onBlur={close}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!open) show(value);
            else {
              const next =
                active < 0 && event.key === "ArrowUp"
                  ? options.length - 1
                  : (active + (event.key === "ArrowDown" ? 1 : -1) + options.length) %
                    options.length;
              setActive(next);
              document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
            }
          } else if (event.key === "Enter") {
            event.preventDefault();
            if (open && options[active]) select(options[active]);
            else {
              close();
              accept?.();
            }
          } else if (event.key === "Escape" && open) {
            event.preventDefault();
            event.stopPropagation();
            setTerm(undefined);
            setActive(-1);
          }
        }}
      />
      {open && (
        <div
          id={listId}
          role="listbox"
          aria-label="URL suggestions"
          className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-gray-200 bg-white p-1 shadow-lg"
          onMouseDown={(event) => event.preventDefault()}
        >
          {groups.map(
            ([group, items]) =>
              items.length > 0 && (
                <div key={group} role="group" aria-label={group} className="p-1">
                  <div className="px-2 py-1 text-xs font-medium text-[#626d79]" aria-hidden>
                    {group}
                  </div>
                  {items.map((option) => {
                    const index = options.indexOf(option);
                    return (
                      <div
                        key={option.url}
                        id={optionId(index)}
                        role="option"
                        aria-selected={active === index}
                        className="cursor-pointer rounded px-2 py-1.5 text-sm aria-selected:bg-gray-100"
                        onMouseMove={() => setActive(index)}
                        onClick={() => select(option)}
                      >
                        <span className="block truncate">{option.title}</span>
                        <span className="block truncate text-xs text-[#626d79]">
                          {option.description ?? option.url}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ),
          )}
        </div>
      )}
    </>
  );
}

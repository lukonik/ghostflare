import { Button } from "@ui-sdk/react/button";
import { ArrowLeft, ChevronRight, Keyboard, PanelRight } from "lucide-react";
import { useEffect, useRef, type Ref } from "react";
import { keyboardShortcutGroups, type ShortcutStyle } from "./shortcut-groups";

const styles: Record<ShortcutStyle, string> = {
  bold: "font-semibold",
  italic: "italic",
  underline: "underline",
  strikethrough: "line-through",
  highlight: "bg-yellow-200 text-black",
  link: "text-pink-700",
  code: "font-mono",
};

export function ShortcutButton({
  ref,
  onOpen,
}: {
  ref: Ref<HTMLButtonElement>;
  onOpen: () => void;
}) {
  return (
    <Button
      ref={ref}
      onClick={onOpen}
      className="-mx-2 flex shrink-0 items-center gap-2 rounded-md px-2 py-2 text-sm font-medium hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-gray-500"
    >
      <Keyboard size={16} aria-hidden />
      Keyboard shortcuts
      <ChevronRight className="ml-auto" size={16} aria-hidden />
    </Button>
  );
}

export function KeyboardShortcuts({
  onClose,
  closeSettings,
}: {
  onClose: () => void;
  closeSettings: () => void;
}) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    back.current?.focus();
  }, []);
  const groups = keyboardShortcutGroups(navigator.userAgent.includes("Mac"));
  return (
    <>
      <header className="flex items-center gap-2 px-4 py-3">
        <Button
          ref={back}
          aria-label="Close keyboard shortcuts panel"
          onClick={onClose}
          className="rounded-full p-2 hover:bg-black/5 focus-visible:outline focus-visible:outline-gray-500"
        >
          <ArrowLeft size={16} aria-hidden />
        </Button>
        <h2 className="flex-1 text-[15px] font-semibold">Keyboard shortcuts</h2>
        <Button
          aria-label="Close settings"
          onClick={closeSettings}
          className="rounded-full bg-black/5 p-2 hover:bg-black/10"
        >
          <PanelRight size={16} aria-hidden />
        </Button>
      </header>
      <div
        data-testid="settings-subview-pane"
        className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-4"
      >
        {groups.map((group) => (
          <section key={group.title}>
            <h3 className="mb-2 border-b border-black/10 pb-2 text-sm font-semibold">
              {group.title}
            </h3>
            <dl>
              {group.shortcuts.map(({ label, style, keys }) => (
                <div
                  data-testid="settings-shortcut-row"
                  key={label}
                  className="-mx-2 flex items-center justify-between gap-2 rounded-md px-2 py-1 text-[13px] leading-[22px] hover:bg-black/5"
                >
                  <dt className={style && styles[style]}>{label}</dt>
                  <dd className="flex shrink-0 gap-1">
                    {keys.map((key) => (
                      <kbd
                        key={key.text}
                        aria-label={key.tooltip}
                        title={key.tooltip}
                        role={key.tooltip ? "img" : undefined}
                        className={`rounded-sm px-1 text-[11px] leading-5 text-gray-600 ${key.mono ? "font-mono" : "font-sans"} ${key.plain ? "" : "bg-black/5"}`}
                      >
                        {key.text}
                      </kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </>
  );
}

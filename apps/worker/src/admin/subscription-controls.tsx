import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
  DialogViewport,
} from "@ui-sdk/react/dialog";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { Check, Circle, MailX, UserRoundPlus } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useSettingsSaveShortcut } from "./navigation-settings";

export type SubscriptionEdit =
  | { key: "portal_name"; value: boolean }
  | { key: "editor_default_email_recipients"; value: "visibility" | "disabled" }
  | { key: "editor_default_email_recipients_filter"; value: null };

type ControlsProps = {
  screen: string;
  policy: string;
  recipientMode: string;
  displayName: boolean;
  busy: boolean;
  confirmOpen: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onSave: (edits: SubscriptionEdit[]) => Promise<void>;
};

function showAccess() {
  document.getElementById("members")?.scrollIntoView({ block: "start" });
  document.getElementById("subscription-access-select")?.focus({ preventScroll: true });
}

function Warning({ children }: { children: ReactNode }) {
  return (
    <p className="mt-6 rounded-lg border border-[#e2e4e6] p-2 text-xs leading-[18px] shadow-sm sm:text-[12.25px]">
      Your{" "}
      <Button
        type="button"
        className="underline decoration-black/30 underline-offset-4 hover:decoration-black focus-visible:outline-2"
        onClick={() => {
          location.hash = "/settings/members";
          showAccess();
        }}
      >
        Subscription access
      </Button>{" "}
      is set to ‘Nobody’, which disables {children}
    </p>
  );
}

const switchStyle =
  "group flex h-4 w-7 shrink-0 items-center rounded-full bg-[#e2e4e6] p-0.5 aria-checked:bg-[#0b0c0d] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40";
const thumbStyle =
  "block size-3 rounded-full bg-white shadow-xs transition-transform group-aria-checked:translate-x-3";

// A sample sign-up form, independent of the publication's available plans.
function PortalIllustration() {
  return (
    <div
      aria-hidden
      className="relative -mx-7 mt-6 -mb-7 hidden overflow-hidden rounded-b-xl bg-[#fafafa] px-5 pt-6 sm:block"
    >
      <div className="mx-auto grid max-w-[440px] grid-cols-3 gap-5 rounded-t-xl bg-white px-9 py-6 font-[Georgia,serif] font-bold shadow-xl">
        <div className="col-span-3 mb-1 flex flex-col items-center gap-2 text-sm">
          <Circle size={28} className="rounded-full bg-[#ff1a75] p-1 text-white" strokeWidth={1} />
          Sign up
          <span className="h-6 w-[184px] rounded border border-black/10 px-2 py-0.5 font-['Koenig_Inter',sans-serif] text-xs font-normal text-[#888e92]">
            jamie@example.com
          </span>
        </div>
        {["Free", "Silver", "Gold"].map((name, index) => (
          <div key={name} className="rounded-lg bg-[#f9f9fa] px-3 pt-1.5 pb-3 leading-5">
            <div className="text-sm text-[#ff1a75]">{name}</div>${index * 5}
            <div className="mt-6 grid gap-1.5">
              <span className="h-1.5 bg-black/5" />
              <span className="h-1.5 w-[70%] bg-black/5" />
              <span className="h-1.5 w-[90%] bg-black/5" />
            </div>
          </div>
        ))}
      </div>
      <UserRoundPlus
        size={48}
        strokeWidth={1.5}
        className="absolute right-6 bottom-6 rounded-full bg-[#ff1a75] p-3 text-white shadow-lg"
      />
    </div>
  );
}

function PortalOptions({
  displayName,
  policy,
  busy,
  confirmOpen,
  onDirtyChange,
  onSave,
  finalFocus,
}: ControlsProps & { finalFocus: RefObject<HTMLButtonElement | null> }) {
  const [draft, setDraft] = useState<boolean>();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const allowed = policy === "all" || policy === "paid";
  const dirty = draft !== undefined && draft !== displayName;
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  async function save() {
    if (!allowed || !dirty || busy || confirmOpen) return;
    setError("");
    try {
      await onSave([{ key: "portal_name", value: draft }]);
      setDraft(undefined);
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save Portal settings.");
    }
  }
  useSettingsSaveShortcut(!confirmOpen, save);
  function close() {
    if (!busy && !confirmOpen) location.hash = "/settings/portal";
  }

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogBackdrop className="fixed inset-0 z-20 bg-black/15 backdrop-blur-[3px]" />
      <DialogViewport className="fixed inset-0 z-20 grid place-items-center overflow-y-auto p-4">
        <DialogContent
          data-testid="portal-modal"
          finalFocus={() => finalFocus.current}
          className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl sm:p-7"
        >
          <header className="flex items-center justify-between gap-3">
            <DialogTitle className="text-xl font-bold tracking-tight">Portal</DialogTitle>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                className="publication-action mt-0!"
                disabled={busy}
                onClick={close}
              >
                Close
              </Button>
              <Button
                type="button"
                className="staff-button-primary publication-save"
                disabled={!dirty || !allowed || busy}
                onClick={save}
              >
                {busy ? "Saving..." : saved ? "Saved" : "Save"}
              </Button>
            </div>
          </header>
          <h3 className="mt-6 border-b border-black/10 pb-3 text-sm font-semibold">
            Signup options
          </h3>
          <div className="mt-6 flex items-center justify-between gap-4 text-sm">
            <label htmlFor="portal-display-name">Display name in signup form</label>
            <Switch
              id="portal-display-name"
              className={switchStyle}
              checked={draft ?? displayName}
              disabled={!allowed || busy}
              onCheckedChange={(value) => {
                setDraft(value);
                setError("");
                setSaved(false);
              }}
            >
              <SwitchThumb className={thumbStyle} />
            </Switch>
          </div>
          {error && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {error}
            </p>
          )}
        </DialogContent>
      </DialogViewport>
    </Dialog>
  );
}

export function SubscriptionControls(props: ControlsProps) {
  const { screen, policy, recipientMode, busy, onSave } = props;
  const customize = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState("");
  // Nobody masks the stored preference. Only an explicit switch edit clears the filter.
  const nobody = policy === "none";
  const enabled = !nobody && recipientMode !== "disabled";
  useEffect(() => {
    if (screen === "/settings/members") showAccess();
    if (screen === "/settings/portal" || screen === "/settings/enable-newsletters") {
      document.getElementById(screen.slice("/settings/".length))?.scrollIntoView();
    }
  }, [screen]);

  async function toggle(checked: boolean) {
    if (busy || nobody) return;
    setError("");
    const edits: SubscriptionEdit[] = [
      { key: "editor_default_email_recipients", value: checked ? "visibility" : "disabled" },
    ];
    if (!checked) edits.push({ key: "editor_default_email_recipients_filter", value: null });
    try {
      await onSave(edits);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save newsletter settings.");
    }
  }

  return (
    <>
      <section
        className="publication-card mt-4 -mx-2 font-['Koenig_Inter',sans-serif] sm:mx-0"
        id="portal"
        data-testid="portal"
      >
        <header className="flex items-start justify-between gap-3">
          <h3 className="text-sm font-semibold">Signup portal</h3>
          <Button
            type="button"
            className="publication-action -mt-1.5! -mb-1.5 text-[13px]! font-medium! max-sm:-mr-3"
            ref={customize}
            disabled={nobody || busy}
            onClick={() => {
              location.hash = "/settings/portal/edit";
            }}
          >
            Customize
          </Button>
        </header>
        <p className="mt-2 text-sm sm:mt-1">Customize members modal signup flow</p>
        {nobody && (
          <Warning>
            the signup portal and member sign-ins. Change to ‘Invite-only’ or another option to
            customize Portal.
          </Warning>
        )}
        <PortalIllustration />
      </section>
      <h2 className="mt-12 mb-5 text-2xl font-bold tracking-tight">Email</h2>
      <section
        className="publication-card -mx-2 font-['Koenig_Inter',sans-serif] sm:mx-0"
        id="enable-newsletters"
        data-testid="enable-newsletters"
      >
        <header className="flex items-start justify-between gap-3">
          <h3 className="text-sm font-semibold">Newsletter sending</h3>
          <Switch
            aria-label="Newsletters"
            className={switchStyle}
            checked={enabled}
            disabled={nobody || busy}
            onCheckedChange={toggle}
          >
            <SwitchThumb className={thumbStyle} />
          </Switch>
        </header>
        <p className="mt-2 text-sm sm:mt-1">
          Newsletter features are active, posts can be sent by email
        </p>
        <div className="mt-6 flex items-center gap-2 text-[13px] leading-5" role="status">
          {enabled ? (
            <Check size={16} className="text-emerald-700" aria-hidden />
          ) : (
            <MailX size={16} className="text-[#888e92]" aria-hidden />
          )}
          {enabled ? "Enabled" : "Disabled"}
        </div>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        )}
        {nobody && (
          <Warning>
            all newsletter sending. Change to ‘Invite-only’ to send newsletters to existing members
            without allowing new signups.
          </Warning>
        )}
      </section>
      {screen === "/settings/portal/edit" && <PortalOptions {...props} finalFocus={customize} />}
    </>
  );
}

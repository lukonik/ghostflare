import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
  DialogViewport,
} from "@ui-sdk/react/dialog";
import { Input } from "@ui-sdk/react/input";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { X } from "lucide-react";
import { useRef, useState, type RefObject } from "react";
import { adminRequest, getAdmin } from "./api";

export function AddNewsletter({
  staffId,
  finalFocus,
  onClose,
}: {
  staffId: string;
  finalFocus: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const nameField = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [optIn, setOptIn] = useState(true);
  const [error, setError] = useState("");
  const client = useQueryClient();
  const subscribers = useQuery({
    queryKey: ["admin", "active-subscriber-count", staffId],
    queryFn: async ({ signal }) => {
      const { meta } = await getAdmin<{ meta: { pagination: { total: number } } }>(
        "members/?filter=newsletters.status:active%2Bemail_disabled:0&limit=1",
        signal,
      );
      return meta.pagination.total;
    },
    retry: false,
  });
  const create = useMutation({
    mutationFn: () =>
      adminRequest("newsletters/", "POST", {
        newsletters: [{ name: name.trim(), description: description.trim() || null }],
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["admin", "newsletter-directory", staffId] });
      void client.invalidateQueries({ queryKey: ["admin", "editor-newsletters"] });
      void client.invalidateQueries({ queryKey: ["admin", "analytics", "newsletters", staffId] });
    },
    onError: (cause) => setError(cause.message),
  });

  function close() {
    if (!create.isPending) onClose();
  }
  function submit() {
    if (create.isPending) return;
    if (!name.trim()) {
      setError("A name is required for your newsletter");
      nameField.current?.focus();
      return;
    }
    // The current newsletter API deliberately refuses bulk enrollment.
    // Never convert an opt-in request into a different write.
    if (optIn) {
      setError(
        "Adding existing subscribers is unavailable. Turn off Opt-in existing subscribers to create this newsletter.",
      );
      return;
    }
    setError("");
    // A late response after Back must not move the Owner away from a new screen.
    create.mutate(undefined, {
      onSuccess: () => {
        if (location.hash.split("?")[0].replace(/\/$/, "") === "#/settings/newsletters/new")
          onClose();
      },
    });
  }

  return (
    <Dialog open closeOnOutsidePress={false} onOpenChange={(open) => !open && close()}>
      <DialogBackdrop className="fixed inset-0 z-30 bg-black/15 backdrop-blur-[3px]" />
      <DialogViewport className="fixed inset-0 z-30 grid place-items-center overflow-y-auto p-4">
        <DialogContent
          data-testid="add-newsletter-modal"
          initialFocus={() => nameField.current}
          finalFocus={() => finalFocus.current}
          className="relative w-full max-w-[480px] rounded-lg bg-white px-4 pt-4 pb-8 font-['Koenig_Inter',sans-serif] text-[13px] leading-[18px] shadow-xl sm:px-8 sm:pt-8"
        >
          <header className="flex items-start justify-between">
            <DialogTitle className="text-[15px] font-semibold sm:text-[22px] sm:leading-7 sm:font-bold sm:tracking-tight">
              Create newsletter
            </DialogTitle>
            <Button
              type="button"
              aria-label="Close"
              className="absolute right-4 top-4 p-2 text-gray-500 sm:hidden"
              disabled={create.isPending}
              onClick={close}
            >
              <X size={16} />
            </Button>
          </header>
          <form
            className="mt-10 grid gap-8"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <label className="grid gap-2 font-medium">
              Name
              <Input
                ref={nameField}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError("");
                }}
                placeholder="Weekly roundup"
                maxLength={191}
                className="publication-input text-[13px]! font-normal"
                disabled={create.isPending}
              />
            </label>
            <label className="grid gap-2 font-medium">
              Description
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={2000}
                className="publication-input h-20! py-2 text-[13px]! font-normal"
                disabled={create.isPending}
              />
            </label>
            <div className="flex items-start justify-between gap-2">
              <div>
                <label htmlFor="opt-in-existing-subscribers" className="font-medium">
                  Opt-in existing subscribers
                </label>
                <p className="mt-0.5 text-[12.25px] leading-[18px] text-[#767b7f]">
                  {optIn ? (
                    subscribers.isPending ? (
                      "Checking existing subscribers…"
                    ) : subscribers.isError ? (
                      "Could not read the subscriber count."
                    ) : (
                      <>
                        Your {subscribers.data.toLocaleString("en-US")} existing subscriber
                        {subscribers.data === 1 ? "" : "s"} cannot be added automatically. Turn this
                        option off to create the newsletter.
                      </>
                    )
                  ) : (
                    "The newsletter will be available to all new members. Existing members won’t be subscribed, but may visit their account area to opt-in to future emails."
                  )}
                </p>
              </div>
              <Switch
                id="opt-in-existing-subscribers"
                className="group flex h-4 w-7 shrink-0 items-center rounded-full bg-[#e2e4e6] p-0.5 aria-checked:bg-[#0b0c0d] focus-visible:outline-2"
                checked={optIn}
                disabled={create.isPending}
                onCheckedChange={(checked) => {
                  setOptIn(checked);
                  setError("");
                }}
              >
                <SwitchThumb className="block size-3 rounded-full bg-white shadow-xs transition-transform group-aria-checked:translate-x-3" />
              </Switch>
            </div>
            {error && (
              <p role="alert" className="text-red-700">
                {error}
              </p>
            )}
            <footer className="flex justify-end gap-3">
              <Button
                type="button"
                className="staff-button-outline text-[13px]! font-medium!"
                disabled={create.isPending}
                onClick={close}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="staff-button-primary text-[13px]!"
                disabled={create.isPending}
              >
                {create.isPending ? "Creating…" : "Create"}
              </Button>
            </footer>
          </form>
        </DialogContent>
      </DialogViewport>
    </Dialog>
  );
}

import { useMutation } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogViewport,
} from "@ui-sdk/react/dialog";
import { CreditCard, Plus } from "lucide-react";
import { useState } from "react";
import { useTiers, type TierReference } from "./api";

export function ComplimentarySubscriptions({
  tiers,
  status,
  save,
}: {
  tiers: readonly TierReference[];
  status: "free" | "comped" | "paid";
  save: (tierId?: string) => Promise<void>;
}) {
  const query = useTiers();
  const [action, setAction] = useState<"add" | "remove">();
  const [selected, setSelected] = useState("");
  const update = useMutation({
    mutationFn: save,
    onSuccess: () => setAction(undefined),
  });
  const activeTiers = (query.data ?? []).filter(({ type, active }) => type === "paid" && active);
  const comped = status === "comped";
  const canAdd =
    status === "free" && tiers.length === 0 && activeTiers.length > 0 && !query.isError;
  const adding = action === "add";

  function open(next: "add" | "remove") {
    update.reset();
    setSelected("");
    setAction(next);
  }

  if (status === "free" && !activeTiers.length && !query.isError && !action) return null;

  return (
    <section aria-labelledby="member-subscriptions-heading" className="my-8">
      <h2 id="member-subscriptions-heading" className="mb-3 font-semibold">
        Subscriptions
      </h2>
      <div
        data-testid="member-subscriptions"
        className="space-y-3 rounded-xl border border-black/10 px-6 py-5"
      >
        {comped ? (
          <div
            className="flex flex-wrap items-center justify-between gap-3"
            data-testid="member-subscription"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden
                className="grid size-12 shrink-0 place-items-center rounded-lg bg-gray-100 text-gray-700"
              >
                Comp
              </span>
              <div className="min-w-0">
                <p className="wrap-break-word font-semibold" data-testid="member-subscription-tier">
                  {tiers
                    .map(
                      (tier) =>
                        tier.name ?? activeTiers.find(({ id }) => id === tier.id)?.name ?? tier.id,
                    )
                    .join(", ") || "Complimentary subscription"}
                </p>
                <p className="text-sm text-gray-600">Complimentary</p>
              </div>
            </div>
            <Button
              className="staff-button-outline whitespace-normal"
              data-testid="remove-complimentary"
              onClick={() => open("remove")}
            >
              Remove complimentary subscription
            </Button>
          </div>
        ) : status === "free" ? (
          <div className="flex flex-col items-center gap-3">
            <CreditCard size={20} aria-hidden className="text-gray-500" />
            <p className="text-gray-600">No subscriptions</p>
            {canAdd && (
              <Button
                className="staff-button-outline flex items-center gap-1.5"
                data-testid="add-complimentary"
                onClick={() => open("add")}
              >
                <Plus size={15} aria-hidden />
                Add complimentary subscription
              </Button>
            )}
          </div>
        ) : (
          <p className="text-gray-600">Paid subscription</p>
        )}
        {query.isPending && <p role="status">Loading tiers…</p>}
        {query.isError && (
          <p role="alert">
            Couldn’t load tiers.{" "}
            <Button className="underline" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </p>
        )}
      </div>
      {action && (
        <Dialog open onOpenChange={(open) => !open && !update.isPending && setAction(undefined)}>
          <DialogBackdrop className="fixed inset-0 z-40 bg-black/30" />
          <DialogViewport className="fixed inset-0 z-40 grid place-items-center p-4">
            <DialogContent
              data-testid={adding ? "add-comp-modal" : "remove-comp-modal"}
              className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl"
            >
              <DialogTitle className="text-lg font-semibold">
                {adding ? "Add complimentary subscription" : "Remove complimentary subscription"}
              </DialogTitle>
              <DialogDescription className="mt-2 text-sm text-gray-600">
                {adding
                  ? "Give this member access to a paid tier."
                  : "This member will lose access granted by their complimentary subscription."}
              </DialogDescription>
              <form
                className="mt-4 space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!update.isPending && (!adding || selected))
                    update.mutate(adding ? selected : undefined);
                }}
              >
                {adding && (
                  <label className="grid gap-1.5 text-sm font-medium">
                    Tier
                    <select
                      data-testid="comp-tier-select"
                      className="staff-input"
                      disabled={update.isPending}
                      value={selected}
                      onChange={(event) => setSelected(event.target.value)}
                    >
                      <option value="">Select a tier</option>
                      {activeTiers.map(({ id, name }) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {update.error && (
                  <p role="alert" className="text-sm text-red-700">
                    {update.error.message}
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-3">
                  <Button
                    type="button"
                    className="staff-button-outline"
                    disabled={update.isPending}
                    onClick={() => setAction(undefined)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    data-testid={
                      adding ? "confirm-add-complimentary" : "confirm-remove-complimentary"
                    }
                    className={`staff-button-primary ${adding ? "" : "bg-red-700"}`}
                    disabled={update.isPending || (adding && !selected)}
                  >
                    {update.isPending ? "Saving…" : adding ? "Add" : "Remove"}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </DialogViewport>
        </Dialog>
      )}
    </section>
  );
}

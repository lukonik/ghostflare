import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
  DialogViewport,
} from "@ui-sdk/react/dialog";
import { useEffect, useState, type RefObject } from "react";
import { useSettingsSaveShortcut } from "../navigation-settings";
import { saveTier, tiersKey, useTiers, type Tier } from "./api";

type LeaveGuard = RefObject<((next: string) => boolean) | null>;

function formatPrice(value: number | null, currency: string | null) {
  return value == null ? "" : `${(value / 100).toFixed(2)} ${currency?.toUpperCase() ?? ""}`;
}

function parsePrice(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(value.trim())) return NaN;
  const amount = Math.round(Number(value) * 100);
  return Number.isSafeInteger(amount) && amount > 0 ? amount : NaN;
}

function TierDialog({
  tier,
  onClose,
  beforeLeave,
}: {
  tier?: Tier;
  onClose: () => void;
  beforeLeave: LeaveGuard;
}) {
  const client = useQueryClient();
  const [form, setForm] = useState<HTMLFormElement | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const initialBenefits = tier?.benefits.join("\n").replace(/\r\n?/g, "\n") ?? "";
  const save = useMutation({
    mutationFn: (values: Parameters<typeof saveTier>[0]) => saveTier(values, tier?.id),
    onSuccess(saved) {
      client.setQueryData<Tier[]>(tiersKey, (items = []) => [
        ...items.filter(({ id }) => id !== saved.id),
        saved,
      ]);
      void client.invalidateQueries({ queryKey: tiersKey });
      onClose();
    },
  });

  useEffect(() => {
    beforeLeave.current = () =>
      !save.isPending &&
      (!dirty || window.confirm("Leave this tier and discard your unsaved changes?"));
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty || save.isPending) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      beforeLeave.current = null;
      window.removeEventListener("beforeunload", warn);
    };
  }, [beforeLeave, dirty, save.isPending]);
  useSettingsSaveShortcut(!save.isPending, () => form?.requestSubmit());

  function submit(form: HTMLFormElement) {
    if (save.isPending) return;
    const fields = new FormData(form);
    const name = String(fields.get("name")).trim();
    const currency = String(fields.get("currency")).trim().toLowerCase();
    const monthly_price = parsePrice(fields.get("monthly_price"));
    const yearly_price = parsePrice(fields.get("yearly_price"));
    const nextErrors: Record<string, string> = {};
    if (!name) nextErrors.name = "Enter a name for the tier";
    const currencies = Intl.supportedValuesOf("currency");
    if (!currencies.includes(currency.toUpperCase()))
      nextErrors.currency = "Enter a valid currency code";
    if (!Number.isFinite(monthly_price))
      nextErrors.monthly_price = "Enter a monthly price greater than zero";
    if (!Number.isFinite(yearly_price))
      nextErrors.yearly_price = "Enter a yearly price greater than zero";
    setErrors(nextErrors);
    const first = Object.keys(nextErrors)[0];
    if (first) {
      form.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
      return;
    }
    // An API-created benefit can itself contain line breaks.
    const benefits = String(fields.get("benefits"));
    save.mutate({
      type: "paid",
      name,
      description: String(fields.get("description")).trim() || null,
      currency,
      monthly_price,
      yearly_price,
      benefits:
        tier && benefits === initialBenefits
          ? tier.benefits
          : benefits
              .split("\n")
              .map((value) => value.trim())
              .filter(Boolean),
    });
  }

  const fields = [
    { name: "name", label: "Name", value: tier?.name ?? "", maxLength: 191 },
    {
      name: "currency",
      label: "Currency",
      value: tier?.currency?.toUpperCase() ?? "USD",
      maxLength: 3,
    },
    {
      name: "monthly_price",
      label: "Monthly price",
      value: tier?.monthly_price == null ? "" : String(tier.monthly_price / 100),
      inputMode: "decimal",
    },
    {
      name: "yearly_price",
      label: "Yearly price",
      value: tier?.yearly_price == null ? "" : String(tier.yearly_price / 100),
      inputMode: "decimal",
    },
  ] as const;

  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogBackdrop className="fixed inset-0 z-40 bg-black/30" />
      <DialogViewport className="fixed inset-0 z-40 grid place-items-center p-4">
        <DialogContent
          data-testid="tier-detail-modal"
          className="max-h-full w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-xl"
        >
          <DialogTitle className="mb-4 text-lg font-semibold">
            {tier ? "Edit tier" : "New tier"}
          </DialogTitle>
          <form
            ref={setForm}
            className="space-y-4"
            noValidate
            onChange={(event) => {
              setDirty(true);
              save.reset();
              const name = event.target instanceof HTMLInputElement ? event.target.name : "";
              if (name && errors[name]) setErrors({ ...errors, [name]: "" });
            }}
            onSubmit={(event) => {
              event.preventDefault();
              submit(event.currentTarget);
            }}
          >
            {fields.map(({ name, label, value, ...attributes }) => (
              <div key={name}>
                <label className="grid gap-1.5 text-sm font-medium">
                  {label}
                  <input
                    {...attributes}
                    autoFocus={name === "name"}
                    className="staff-input w-full"
                    name={name}
                    defaultValue={value}
                    readOnly={save.isPending}
                    aria-invalid={Boolean(errors[name]) || undefined}
                    aria-describedby={errors[name] ? `tier-${name}-error` : undefined}
                  />
                </label>
                {errors[name] && (
                  <p id={`tier-${name}-error`} role="alert" className="mt-1 text-sm text-red-700">
                    {errors[name]}
                  </p>
                )}
              </div>
            ))}
            <label className="grid gap-1.5 text-sm font-medium">
              Description
              <textarea
                className="staff-input min-h-16"
                name="description"
                defaultValue={tier?.description ?? ""}
                readOnly={save.isPending}
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Benefits
              <textarea
                className="staff-input min-h-16"
                name="benefits"
                defaultValue={initialBenefits}
                aria-describedby="tier-benefits-help"
                readOnly={save.isPending}
              />
            </label>
            <p id="tier-benefits-help" className="text-xs text-gray-600">
              Enter one benefit per line.
            </p>
            {save.error && (
              <p role="alert" className="text-sm text-red-700">
                {save.error.message}
              </p>
            )}
            <div className="flex justify-end gap-3">
              <Button
                type="button"
                className="staff-button-outline"
                disabled={save.isPending}
                onClick={onClose}
              >
                Cancel
              </Button>
              <Button type="submit" className="staff-button-primary" disabled={save.isPending}>
                {save.isPending ? "Saving…" : "Save"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </DialogViewport>
    </Dialog>
  );
}

export function TierSettings({ beforeLeave }: { beforeLeave: LeaveGuard }) {
  const query = useTiers();
  const [editing, setEditing] = useState<Tier | "new">();
  const tiers = (query.data ?? [])
    .filter(({ type }) => type === "paid")
    .sort((a, b) => (a.monthly_price ?? 0) - (b.monthly_price ?? 0));
  return (
    <main className="min-w-0 flex-1 px-6 py-8 sm:px-10 lg:pt-14">
      <div className="mx-auto max-w-[680px]">
        <a href="#/settings" className="text-sm text-gray-600 hover:underline">
          Settings
        </a>
        <section
          data-testid="tiers"
          aria-labelledby="tier-heading"
          className="publication-card mt-4"
        >
          <header className="flex items-start justify-between gap-3">
            <h1 id="tier-heading" className="text-2xl font-bold tracking-tight">
              Tiers
            </h1>
            <Button
              className="staff-button-primary"
              disabled={query.isPending || query.isError}
              onClick={() => setEditing("new")}
            >
              Add tier
            </Button>
          </header>
          {query.isPending && (
            <p role="status" className="mt-3 text-sm">
              Loading tiers…
            </p>
          )}
          {query.isError && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {query.error.message}{" "}
              <Button className="underline" onClick={() => void query.refetch()}>
                Retry
              </Button>
            </p>
          )}
          {query.isSuccess && !tiers.length && (
            <p className="mt-3 text-sm text-gray-600">No paid tiers yet.</p>
          )}
          {tiers.length > 0 && (
            <ul className="mt-4 divide-y divide-black/10 border-t border-black/10">
              {tiers.map((tier) => (
                <li key={tier.id} className="flex items-start justify-between gap-4 py-4">
                  <div className="min-w-0 wrap-break-word">
                    <h2 className="font-semibold">
                      {tier.name}
                      {!tier.active && (
                        <span className="ml-2 text-xs font-normal text-gray-500">Archived</span>
                      )}
                    </h2>
                    <p className="mt-1 text-sm">
                      {formatPrice(tier.monthly_price, tier.currency)} / month ·{" "}
                      {formatPrice(tier.yearly_price, tier.currency)} / year
                    </p>
                    {tier.description && (
                      <p className="mt-1 text-sm text-gray-600">{tier.description}</p>
                    )}
                  </div>
                  <Button
                    className="publication-action shrink-0"
                    aria-label={`Edit ${tier.name}`}
                    onClick={() => setEditing(tier)}
                  >
                    Edit
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {editing && (
        <TierDialog
          tier={editing === "new" ? undefined : editing}
          onClose={() => setEditing(undefined)}
          beforeLeave={beforeLeave}
        />
      )}
    </main>
  );
}

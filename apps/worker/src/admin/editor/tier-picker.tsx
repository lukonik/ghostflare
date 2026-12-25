import { Button } from "@ui-sdk/react/button";
import { useTiers, type TierReference } from "../tiers/api";
import { tiersRequired } from "./use-draft";

export function TierPicker({
  selected,
  disabled,
  onChange,
}: {
  selected: readonly TierReference[];
  disabled: boolean;
  onChange: (tiers: readonly TierReference[]) => void;
}) {
  const query = useTiers();
  if (query.isPending)
    return (
      <p role="status" className="mt-2 text-sm">
        Loading tiers…
      </p>
    );
  if (query.isError)
    return (
      <p role="alert" className="mt-2 text-sm">
        Couldn’t load tiers.{" "}
        <Button className="underline" onClick={() => void query.refetch()}>
          Retry
        </Button>
      </p>
    );

  const paid = query.data.filter(({ type }) => type === "paid");
  const listed = new Set(query.data.map(({ id }) => id));
  const groups = [
    { label: "Active tiers", items: paid.filter(({ active }) => active) },
    { label: "Archived tiers", items: paid.filter(({ active }) => !active) },
    { label: "Unavailable tiers", items: selected.filter(({ id }) => !listed.has(id)) },
  ];

  return (
    <fieldset
      disabled={disabled}
      aria-describedby={selected.length ? undefined : "post-tiers-error"}
      className="mt-3 space-y-3 rounded-md border border-black/10 bg-white p-3 text-sm"
    >
      <legend className="px-1 font-medium">Tiers</legend>
      {groups
        .filter(({ items }) => items.length)
        .map(({ label, items }) => (
          <div key={label} role="group" aria-label={label} className="space-y-2">
            <p className="text-xs font-medium text-gray-600">{label}</p>
            {items.map((tier) => {
              const checked = selected.some(({ id }) => id === tier.id);
              return (
                <label key={tier.id} className="flex items-center gap-2 break-words">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      onChange(
                        checked ? selected.filter(({ id }) => id !== tier.id) : [...selected, tier],
                      )
                    }
                  />
                  {tier.name ?? tier.id}
                </label>
              );
            })}
          </div>
        ))}
      {paid.length === 0 && <p className="text-gray-600">No paid tiers are configured.</p>}
      {!selected.length && (
        <p id="post-tiers-error" className="text-red-700">
          {tiersRequired}
        </p>
      )}
    </fieldset>
  );
}

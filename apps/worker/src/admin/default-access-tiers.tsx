import { Button } from "@ui-sdk/react/button";
import {
  Select,
  SelectContent,
  SelectEmpty,
  SelectGroup,
  SelectGroupLabel,
  SelectInput,
  SelectItem,
  SelectItemIndicator,
  SelectList,
  SelectTrigger,
} from "@ui-sdk/react/select";
import { Check, ChevronDown, Search } from "lucide-react";
import { useTiers } from "./tiers/api";

function readSelection(value: string): string[] | undefined {
  try {
    const ids: unknown = JSON.parse(value);
    if (Array.isArray(ids) && ids.every((id) => typeof id === "string" && id.trim())) return ids;
  } catch {
    // The Admin API also accepts arbitrary strings. Keep unrelated settings editable.
  }
}

export function DefaultAccessTiers({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const query = useTiers();
  const tiers = query.data ?? [];
  const saved = readSelection(value);
  const selected = saved ?? [];
  const groups = [
    { label: "Active Tiers", items: tiers.filter(({ active }) => active) },
    { label: "Archived Tiers", items: tiers.filter(({ active }) => !active) },
  ].filter(({ items }) => items.length);
  const names = groups
    .flatMap(({ items }) => items)
    .filter(({ id }) => selected.includes(id))
    .map(({ name }) => name)
    .join(", ");

  return (
    <div className="grid gap-4 sm:grid-cols-2 sm:items-center sm:gap-x-[50px]">
      <span id="tiers-select-label" className="text-[13px]">
        Select specific tiers
      </span>
      {query.isError ? (
        <p role="alert" className="text-[13px] text-red-700">
          Couldn’t load tiers.{" "}
          <Button
            type="button"
            className="underline"
            disabled={disabled}
            onClick={() => void query.refetch()}
          >
            Retry
          </Button>
        </p>
      ) : (
        <Select multiple value={selected} onValueChange={(ids) => onChange(JSON.stringify(ids))}>
          <SelectTrigger
            aria-labelledby="tiers-select-label"
            data-testid="tiers-select"
            className="publication-input flex min-w-0 items-center justify-between gap-2 text-[13px]! aria-expanded:bg-[#f7f7f8]"
            disabled={disabled || query.isPending}
          >
            <span className="truncate text-left" title={names}>
              {names || (
                <span className="text-[#888e92]">
                  {query.isPending ? "Loading..." : "Select..."}
                </span>
              )}
            </span>
            <ChevronDown className="shrink-0 text-[#888e92]" size={14} aria-hidden />
          </SelectTrigger>
          <SelectContent
            alignItemWithTrigger={false}
            className="z-50 w-(--anchor-width) max-w-[calc(100vw-24px)] rounded-lg border border-black/5 bg-white shadow-md"
          >
            <div className="flex h-8 items-center gap-2 border-b border-[#ebebeb] px-3">
              <Search size={14} className="shrink-0 text-[#888e92]" aria-hidden />
              <SelectInput
                aria-label="Search tiers"
                placeholder="Search..."
                className="min-w-0 flex-1 text-[13px] outline-none placeholder:text-[#888e92]"
              />
            </div>
            <SelectList className="max-h-60 overflow-y-auto p-2.5">
              {groups.map(({ label, items }) => (
                <SelectGroup key={label} className="mt-3 first:mt-0">
                  <SelectGroupLabel className="px-2 py-1.5 text-[11px] font-medium text-[#888e92]">
                    {label}
                  </SelectGroupLabel>
                  {items.map(({ id, name }) => (
                    <SelectItem
                      key={id}
                      value={id}
                      label={name}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[13px] outline-none data-highlighted:bg-[#f7f7f8]"
                    >
                      <span className="truncate">{name}</span>
                      <SelectItemIndicator>
                        <Check size={14} aria-hidden />
                      </SelectItemIndicator>
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectList>
            <SelectEmpty className="px-3 pb-3 text-center text-[13px] text-[#626d79]">
              No results found.
            </SelectEmpty>
          </SelectContent>
        </Select>
      )}
      {!saved && (
        <p role="alert" className="text-[13px] text-red-700 sm:col-start-2">
          Couldn’t read the saved tiers. Select the tiers again.
        </p>
      )}
    </div>
  );
}

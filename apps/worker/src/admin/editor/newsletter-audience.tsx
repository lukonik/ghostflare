import { Button } from "@ui-sdk/react/button";
import {
  Combobox,
  ComboboxChip,
  ComboboxChipRemove,
  ComboboxChips,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxLabel,
  ComboboxList,
  ComboboxTrigger,
} from "@ui-sdk/react/combobox";
import { Check, ChevronDown, UsersRound, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import type { PostVisibility } from "./content";
import {
  freeSegment,
  paidSegment,
  tierSegment,
  useRecipientCount,
  type NewsletterOptions,
} from "./newsletter";

export interface Audience {
  free: boolean;
  paid: boolean;
  specific: boolean;
  tierSlugs: string[];
}

export function defaultAudience(
  visibility: PostVisibility,
  tierIds: readonly string[],
  tiers: NewsletterOptions["tiers"] = [],
  filter: unknown = null,
): Audience {
  if (filter !== null) {
    // Do not silently expand an unsupported saved filter to the post audience.
    const all = filter === "all" || filter === `${freeSegment},${paidSegment}`;
    return {
      free: all || filter === freeSegment,
      paid: all || filter === paidSegment,
      specific: false,
      tierSlugs: [],
    };
  }
  const all = visibility === "public" || visibility === "members";
  return {
    free: all,
    paid: all || visibility === "paid",
    specific: visibility === "tiers",
    tierSlugs:
      visibility === "tiers"
        ? tiers.filter(({ id }) => tierIds.includes(id)).map(({ slug }) => slug)
        : [],
  };
}

export const specificSegment = (audience: Audience) =>
  audience.specific ? audience.tierSlugs.map(tierSegment).join(",") : "";

export function audienceSegment(audience: Audience) {
  return [
    audience.free ? freeSegment : "",
    audience.paid ? paidSegment : "",
    specificSegment(audience),
  ]
    .filter(Boolean)
    .join(",");
}

export const newsletterSelect = "staff-input min-w-0 max-w-full bg-white";

function RecipientCheckbox({
  testId,
  checked,
  onChange,
  children,
}: {
  testId?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex min-h-4 items-center gap-2">
      <input
        type="checkbox"
        data-testid={testId}
        className="size-4 shrink-0 accent-[#15171a]"
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      <span className="min-w-0 wrap-break-word">{children}</span>
    </label>
  );
}

const number = (value: number) => value.toLocaleString("en-US");

function countLabel(count: number | undefined) {
  return count === undefined ? null : <span className="text-gray-500"> ({number(count)})</span>;
}

function RecipientTierPicker({
  tiers,
  selected,
  onChange,
}: {
  tiers: NewsletterOptions["tiers"];
  selected: string[];
  onChange: (tierSlugs: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const tierName = (slug: string) => tiers.find((tier) => tier.slug === slug)?.name ?? slug;
  const groups = [
    { label: "Active tiers", tiers: tiers.filter(({ active }) => active) },
    { label: "Archived tiers", tiers: tiers.filter(({ active }) => !active) },
  ];

  return (
    <div data-testid="publish-recipient-segments" className="mt-2 grid gap-1.5">
      <Combobox
        multiple
        value={selected}
        itemToLabel={tierName}
        open={open}
        onOpenChange={setOpen}
        onValueChange={(next) => {
          onChange(next);
          setOpen(false);
        }}
      >
        <ComboboxLabel className="font-medium">Selection</ComboboxLabel>
        <ComboboxChips className="relative flex min-h-8 min-w-0 flex-wrap items-center gap-1 rounded-lg border border-black/15 bg-white py-0.5 pr-8 pl-1 focus-within:border-gray-500 focus-within:ring-2 focus-within:ring-black/10">
          {selected.map((slug) => (
            <ComboboxChip
              key={slug}
              value={slug}
              className="flex min-w-0 max-w-full items-center gap-1 rounded-full bg-black/5 px-2 text-xs font-medium focus-visible:outline-2"
            >
              <span className="truncate" title={tierName(slug)}>
                {tierName(slug)}
              </span>
              <ComboboxChipRemove
                type="button"
                aria-label={`Remove ${tierName(slug)}`}
                className="-mr-1 flex size-5 shrink-0 items-center justify-center rounded-full hover:bg-black/10 focus-visible:outline-2"
              >
                <X size={12} aria-hidden />
              </ComboboxChipRemove>
            </ComboboxChip>
          ))}
          <ComboboxInput
            placeholder={selected.length ? undefined : "Search tiers…"}
            className="min-h-6 min-w-14 flex-1 bg-transparent px-1 outline-none placeholder:text-gray-500"
            onClick={() => setOpen(true)}
          />
          <ComboboxTrigger
            type="button"
            aria-label="Show tiers"
            className="absolute inset-y-0 right-0 flex w-8 items-center justify-center rounded-r-lg text-gray-500 hover:text-black"
          >
            <ChevronDown size={14} aria-hidden />
          </ComboboxTrigger>
        </ComboboxChips>
        <ComboboxContent
          align="start"
          sideOffset={4}
          className="z-50 w-(--anchor-width) max-h-(--available-height) overflow-y-auto rounded-lg border border-black/10 bg-white p-1 text-[13px] shadow-lg"
        >
          <ComboboxEmpty className="px-2 py-1.5 text-gray-500">No matching tiers.</ComboboxEmpty>
          <ComboboxList className="max-h-52 overflow-y-auto">
            {groups
              .filter(({ tiers }) => tiers.length)
              .map((group) => (
                <ComboboxGroup key={group.label}>
                  <ComboboxGroupLabel className="px-2 py-1 text-xs font-medium text-gray-500">
                    {group.label}
                  </ComboboxGroupLabel>
                  {group.tiers.map((tier) => (
                    <ComboboxItem
                      key={tier.id}
                      value={tier.slug}
                      label={tier.name}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 data-highlighted:bg-gray-100"
                    >
                      <span className="wrap-break-word">{tier.name}</span>
                      <ComboboxItemIndicator>
                        <Check size={14} aria-hidden />
                      </ComboboxItemIndicator>
                    </ComboboxItem>
                  ))}
                </ComboboxGroup>
              ))}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}

export function NewsletterAudience({
  options,
  open,
  onToggle,
  canCount,
  audience,
  selectedCount,
  defaultTiersPending,
  onChange,
}: {
  options: NewsletterOptions;
  open: boolean;
  onToggle: () => void;
  canCount: boolean;
  audience: Audience;
  selectedCount: ReturnType<typeof useRecipientCount>;
  defaultTiersPending: boolean;
  onChange: (audience: Audience) => void;
}) {
  const details = useId();
  const newsletterLabel = useId();
  const { newsletters, tiers, directory, tierDirectory, selected } = options;
  const showPaid = options.settings.data?.paid === true;
  // The untouched default includes complimentary subscribers. Once the writer
  // edits the selection, Ghost drops the paid segment when Stripe is absent.
  function edit(patch: Partial<Audience>) {
    onChange({ ...audience, ...patch, ...(!showPaid && { paid: false }) });
  }
  const specificFilter = specificSegment(audience);
  const recipientFilter = audienceSegment(audience);
  const free = useRecipientCount(selected, freeSegment, canCount && open && !directory.isError);
  const paid = useRecipientCount(
    selected,
    paidSegment,
    showPaid && canCount && open && !directory.isError,
  );
  const specific = useRecipientCount(
    selected,
    specificFilter,
    canCount && open && !directory.isError,
  );
  const count = canCount && !selectedCount.isError ? selectedCount.data : undefined;
  const hasCountError = [selectedCount, free, paid, specific].some((query) => query.isError);
  const everyone = audience.free && audience.paid;
  const selectedKind = everyone || specificFilter ? "specific" : audience.free ? "free" : "paid";
  const descriptor =
    count === undefined
      ? selectedKind.charAt(0).toUpperCase() + selectedKind.slice(1)
      : selectedKind;
  const recipientLabel = recipientFilter
    ? [
        everyone && (count === undefined || count > 1) ? "All" : "",
        count === undefined ? "" : number(count),
        everyone ? "" : descriptor,
        count === 1 ? "subscriber" : "subscribers",
        newsletters.length > 1 ? "of " + selected?.name : "",
      ]
        .filter(Boolean)
        .join(" ")
    : "Not sent as newsletter";

  return (
    <div data-testid="publish-setting-email-recipients">
      <Button
        type="button"
        aria-expanded={open}
        aria-controls={details}
        className="flex min-h-14 w-full items-center gap-3 px-1 text-left"
        onClick={onToggle}
      >
        <UsersRound size={16} aria-hidden className="shrink-0" />
        <span aria-live="polite" className="min-w-0 wrap-break-word">
          {selected && !directory.isError && !defaultTiersPending
            ? recipientLabel
            : "Newsletter audience"}
        </span>
        <ChevronDown
          aria-hidden
          size={16}
          className={`ml-auto shrink-0 ${open ? "rotate-180" : ""}`}
        />
      </Button>
      <div id={details} hidden={!open} className="space-y-4 pb-5 pl-8 pr-1 text-[13px] leading-4">
        {directory.isPending ? (
          <p role="status">Loading newsletters…</p>
        ) : directory.isError ? (
          <p role="alert">
            Couldn’t load newsletters.{" "}
            <Button type="button" className="underline" onClick={() => void directory.refetch()}>
              Retry
            </Button>
          </p>
        ) : !selected ? (
          <p>No active newsletters.</p>
        ) : (
          <>
            <fieldset disabled={defaultTiersPending} className="grid min-w-0 gap-3">
              <legend className="sr-only">Newsletter recipients</legend>
              {defaultTiersPending && <p role="status">Loading recipient tiers…</p>}
              <RecipientCheckbox
                testId="publish-recipient-free"
                checked={audience.free}
                onChange={(free) => edit({ free })}
              >
                Free {canCount && !free.isError && countLabel(free.data)}
              </RecipientCheckbox>
              {showPaid && (
                <RecipientCheckbox
                  testId="publish-recipient-paid"
                  checked={audience.paid}
                  onChange={(paid) => edit({ paid })}
                >
                  Paid {canCount && !paid.isError && countLabel(paid.data)}
                </RecipientCheckbox>
              )}
              {(tiers.length > 1 || audience.specific) && (
                <RecipientCheckbox
                  testId="publish-recipient-specific"
                  checked={audience.specific}
                  onChange={(specific) => edit({ specific })}
                >
                  Specific people{" "}
                  {canCount && !specific.isError && specificFilter && countLabel(specific.data)}
                </RecipientCheckbox>
              )}
              {audience.specific && tiers.length > 0 && (
                <RecipientTierPicker
                  tiers={tiers}
                  selected={audience.tierSlugs}
                  onChange={(tierSlugs) => edit({ tierSlugs })}
                />
              )}
              {tierDirectory.isError && (
                <p role="alert">
                  Couldn’t load tiers.{" "}
                  <Button
                    type="button"
                    className="underline"
                    onClick={() => void tierDirectory.refetch()}
                  >
                    Retry
                  </Button>
                </p>
              )}
            </fieldset>
            {newsletters.length > 1 && (
              <div className="grid gap-1.5">
                <label htmlFor={newsletterLabel} className="font-medium">
                  Newsletter
                </label>
                <select
                  data-testid="publish-newsletter-select"
                  className={newsletterSelect}
                  id={newsletterLabel}
                  value={selected.slug}
                  onChange={(event) => options.choose(event.currentTarget.value)}
                >
                  {newsletters.map((newsletter) => (
                    <option key={newsletter.id} value={newsletter.slug}>
                      {newsletter.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {canCount && hasCountError && (
              <p role="status" className="text-gray-600">
                Couldn’t load recipient counts.{" "}
                <Button
                  type="button"
                  className="underline"
                  onClick={() => {
                    for (const query of [selectedCount, free, paid, specific]) {
                      if (query.isError) void query.refetch({ cancelRefetch: false });
                    }
                  }}
                >
                  Retry
                </Button>
              </p>
            )}
            {!options.deliveryEnabled && (
              <p className="text-gray-600">Newsletter delivery is off.</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";
import { ChevronDown } from "lucide-react";
import type { WebMetric } from "./api";
import { formatCount, sumMetric } from "./chart";

export const metrics = [
  {
    value: "visits",
    label: "Unique visitors",
    color: "bg-[#7bd4ff]",
    testId: "unique-visitors-kpi",
  },
  { value: "pageviews", label: "Total views", color: "bg-[#77d6e4]", testId: "total-views-kpi" },
] as const;

export type TrafficMetric = (typeof metrics)[number]["value"];

export function TrafficMetricMenu({
  rows,
  value,
  onChange,
}: {
  rows: WebMetric[];
  value: TrafficMetric;
  onChange: (value: TrafficMetric) => void;
}) {
  const selected = value === "visits" ? metrics[0] : metrics[1];
  return (
    <Menu>
      <MenuTrigger
        type="button"
        className="mx-6 flex w-[calc(100%-3rem)] items-center justify-between border-b border-black/[.09] px-3 py-5 text-left focus-visible:outline-2"
      >
        <span className="grid justify-items-start gap-2">
          <span className="flex items-center gap-1.5 text-sm text-[#78818b]">
            <span className={`size-2 rounded-full ${selected.color}`} />
            {selected.label}
          </span>
          <strong className="text-xl leading-none font-semibold tracking-tight">
            {formatCount(sumMetric(rows, value))}
          </strong>
        </span>
        <ChevronDown aria-hidden size={16} className="text-[#78818b]" />
      </MenuTrigger>
      <MenuContent
        align="end"
        sideOffset={4}
        className="z-50 w-56 rounded-[10px] border border-black/5 bg-white p-1 text-[13px] shadow-md"
      >
        {metrics.map((metric) => (
          <MenuItem
            key={metric.value}
            value={metric.value}
            className="rounded-md px-2 py-1.5 outline-none data-highlighted:bg-[#f7f8f8] focus:bg-[#f7f8f8]"
            onSelect={() => onChange(metric.value)}
          >
            {metric.label}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

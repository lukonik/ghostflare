import { useState } from "react";
import type { WebMetric } from "./api";

const count = new Intl.NumberFormat();
const monthDay = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const hour = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

export const formatCount = (value: number | string) => count.format(Number(value));
export const sumMetric = (rows: WebMetric[], metric: "visits" | "pageviews") =>
  rows.reduce((sum, row) => sum + Number(row[metric]), 0);

function chartCeiling(values: number[], compact: boolean) {
  const max = Math.max(0, ...values);
  if (compact) return max || 1;
  const min = Math.min(...values);
  if (values.length === 0 || min === max) return max + 1;

  // Match Shade's web chart padding and rounding, with zero as the lower bound.
  const paddedMax = max * 1.02;
  const magnitude = Math.floor(Math.log10(paddedMax - min * 0.98));
  const step = Math.pow(10, magnitude);
  return Math.ceil(paddedMax / step) * step;
}

export function TrafficChart({
  rows,
  metric,
  today,
  compact = false,
}: {
  rows: WebMetric[];
  metric: "visits" | "pageviews";
  today: boolean;
  compact?: boolean;
}) {
  const [active, setActive] = useState<number>();
  const series = rows.map((row) => Number(row[metric]));
  const ceiling = chartCeiling(series, compact);
  const midpoint = ceiling / 2;
  const yTicks = Number.isInteger(midpoint) ? [ceiling, midpoint, 0] : [ceiling, 0];
  const points = series.map((value, index) => ({
    x: series.length === 1 ? 50 : (100 * index) / (series.length - 1),
    y: 100 - (100 * value) / ceiling,
  }));
  const line =
    points.length > 1
      ? `M ${points.map(({ x, y }) => `${x.toFixed(3)} ${y.toFixed(3)}`).join(" L ")}`
      : "M 0 100 H 100";
  const xTicks = rows.length > 1 ? [rows[0], rows[rows.length - 1]] : rows;
  const color = metric === "visits" ? "oklch(0.685 0.18 230)" : "oklch(0.685 0.13 210)";
  const dateLabel = (value: string) => {
    // Tinybird returns clock labels in the requested timezone. Treat them as
    // calendar coordinates so Intl does not apply a second timezone shift.
    const date = new Date(`${value.slice(0, 10)}T${value.slice(11, 19) || "00:00:00"}Z`);
    return today ? hour.format(date).replace(/\s/g, "").toLowerCase() : monthDay.format(date);
  };
  const selected = active === undefined ? undefined : rows[active];
  const point = active === undefined ? undefined : points[active];

  return (
    <figure
      className={`m-0 px-4 sm:px-7 ${compact ? "pt-4 pb-5" : "pt-7 pb-5 sm:pt-10 sm:pb-8"}`}
      aria-label={metric === "visits" ? "Unique visitors over time" : "Total views over time"}
    >
      <div
        className={`grid gap-x-2 text-[11px] text-[#606873] ${compact ? "grid-cols-1" : "grid-cols-[minmax(1.25rem,max-content)_minmax(0,1fr)]"}`}
      >
        {!compact && (
          <div className="relative text-right select-none" aria-hidden>
            {yTicks.map((tick) => (
              <span
                key={tick}
                className="absolute right-0 -translate-y-1/2"
                style={{ top: `${100 - (100 * tick) / ceiling}%` }}
              >
                {formatCount(tick)}
              </span>
            ))}
            <span className="invisible">{formatCount(ceiling)}</span>
          </div>
        )}
        <div
          className={`relative ${compact ? "h-[clamp(74px,6vw,96px)]" : "h-[clamp(135px,12vw,240px)]"}`}
          onPointerMove={(event) => {
            if (!series.length) return;
            const plot = event.currentTarget.getBoundingClientRect();
            setActive(
              Math.min(
                series.length - 1,
                Math.max(
                  0,
                  Math.round(((event.clientX - plot.left) / plot.width) * (series.length - 1)),
                ),
              ),
            );
          }}
          onPointerLeave={() => setActive(undefined)}
        >
          {yTicks.map((tick) => (
            <div
              key={tick}
              aria-hidden
              className="absolute inset-x-0 border-t border-black/[.07]"
              style={{ top: `${100 - (100 * tick) / ceiling}%` }}
            />
          ))}
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full overflow-visible"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            {points.length > 1 && (
              <path d={`${line} L 100 100 H 0 Z`} fill={color} fillOpacity={0.1} />
            )}
            {(points.length !== 1 || series[0] === 0) && (
              <path
                d={line}
                fill="none"
                stroke={color}
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
          {points.length === 1 && series[0] > 0 && (
            <span
              className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{ background: color, left: `${points[0].x}%`, top: `${points[0].y}%` }}
            />
          )}
          {selected && point && (
            <div
              className="pointer-events-none absolute inset-y-0 border-l border-gray-300"
              style={{ left: `${point.x}%` }}
            >
              <span
                className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border bg-white"
                style={{ top: `${point.y}%`, borderColor: color }}
              />
              <span
                className={`absolute top-1 rounded-md border border-gray-200 bg-white px-2 py-1 whitespace-nowrap shadow-sm ${point.x > 55 ? "right-2" : "left-2"}`}
              >
                {dateLabel(selected.date)} · {formatCount(selected[metric])}
              </span>
            </div>
          )}
        </div>
        {!compact && <div />}
        <div
          className={`flex pt-2 ${xTicks.length === 1 ? "justify-center" : "justify-between"}`}
          aria-hidden
        >
          {xTicks.map(({ date }) => (
            <span key={date}>{dateLabel(date)}</span>
          ))}
        </div>
      </div>
      {rows.length > 0 && (
        <figcaption className="sr-only">
          <ul>
            {rows.map((row) => (
              <li key={row.date}>
                {dateLabel(row.date)} · {formatCount(row[metric])}
              </li>
            ))}
          </ul>
        </figcaption>
      )}
    </figure>
  );
}

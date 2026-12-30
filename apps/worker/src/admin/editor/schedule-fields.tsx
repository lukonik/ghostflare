import { useId, type Ref } from "react";
import { normalizeScheduleTime, type ScheduleFieldsValue } from "./schedule";

const field =
  "w-full min-w-0 rounded-md border border-black/15 bg-white px-2 py-1.5 text-sm disabled:opacity-60";

export function ScheduleFields({
  label,
  zoneLabel,
  value,
  prefix,
  onChange,
  onCommit,
  error,
  dateRef,
  timeRef,
  compact = false,
}: {
  label: string;
  zoneLabel: string;
  value: ScheduleFieldsValue;
  prefix: "publish-schedule" | "settings-publish";
  onChange?: (value: ScheduleFieldsValue) => void;
  onCommit?: (value: ScheduleFieldsValue, field: "date" | "time") => void;
  error?: string;
  dateRef?: Ref<HTMLInputElement>;
  timeRef?: Ref<HTMLInputElement>;
  compact?: boolean;
}) {
  const helpId = useId();
  const errorId = useId();
  const description = error ? `${helpId} ${errorId}` : helpId;

  return (
    <fieldset disabled={!onChange} className="min-w-0 space-y-2">
      <legend className={compact ? "sr-only" : "text-sm font-semibold"}>{label}</legend>
      <p id={helpId} className={compact ? "sr-only" : "text-xs text-gray-600"}>
        {compact ? zoneLabel : <span>{zoneLabel}</span>} (publication timezone)
      </p>
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0 text-xs text-gray-700">
          <span className={compact ? "sr-only" : undefined}>Publish date</span>
          <input
            type="date"
            ref={dateRef}
            className={compact ? `${field} h-8 py-0 text-[13px]` : field}
            aria-describedby={description}
            aria-invalid={error ? true : undefined}
            data-testid={`${prefix}-date`}
            value={value.date}
            onChange={(event) => onChange?.({ ...value, date: event.currentTarget.value })}
            onBlur={(event) => onCommit?.({ ...value, date: event.currentTarget.value }, "date")}
          />
        </label>
        <label className="relative min-w-0 text-xs text-gray-700">
          <span className={compact ? "sr-only" : undefined}>Publish time</span>
          <span
            className={
              compact
                ? "flex items-center gap-2 rounded-md border border-black/15 bg-white px-2"
                : "block"
            }
          >
            {compact && (
              <span aria-hidden="true" className="shrink-0 text-xs text-gray-500">
                {zoneLabel}
              </span>
            )}
            <input
              type={compact ? "text" : "time"}
              inputMode={compact ? "numeric" : undefined}
              ref={timeRef}
              className={compact ? "h-7.5 w-full min-w-0 text-[13px]" : field}
              aria-describedby={description}
              aria-invalid={error ? true : undefined}
              data-testid={`${prefix}-time`}
              value={value.time}
              onChange={(event) => onChange?.({ ...value, time: event.currentTarget.value })}
              onBlur={(event) =>
                onCommit?.(
                  { ...value, time: normalizeScheduleTime(event.currentTarget.value) },
                  "time",
                )
              }
            />
          </span>
        </label>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </fieldset>
  );
}

import { useId, type Ref } from "react";
import { normalizeScheduleTime, type ScheduleFieldsValue } from "./schedule";

const field =
  "w-full min-w-0 rounded-md border border-black/15 bg-white px-2 py-1.5 text-sm disabled:opacity-60";

export function ScheduleFields({
  label,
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
  value: ScheduleFieldsValue;
  prefix: "publish-schedule" | "settings-publish";
  onChange?: (value: ScheduleFieldsValue) => void;
  onCommit?: (value: ScheduleFieldsValue) => void;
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
        UTC (publication timezone)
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
            onBlur={(event) => onCommit?.({ ...value, date: event.currentTarget.value })}
          />
        </label>
        <label className="relative min-w-0 text-xs text-gray-700">
          <span className={compact ? "sr-only" : undefined}>Publish time</span>
          {compact && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-2 text-[12px] text-gray-500"
            >
              UTC
            </span>
          )}
          <input
            type={compact ? "text" : "time"}
            inputMode={compact ? "numeric" : undefined}
            ref={timeRef}
            className={compact ? `${field} h-8 py-0 pl-11 text-[13px]` : field}
            aria-describedby={description}
            aria-invalid={error ? true : undefined}
            data-testid={`${prefix}-time`}
            value={value.time}
            onChange={(event) => onChange?.({ ...value, time: event.currentTarget.value })}
            onBlur={(event) =>
              onCommit?.({ ...value, time: normalizeScheduleTime(event.currentTarget.value) })
            }
          />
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

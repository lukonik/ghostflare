import { useQuery } from "@tanstack/react-query";
import { getAllTimezones } from "countries-and-timezones";
import { publicationQuery, type SettingsResponse } from "../publication-query";

const defaultLead = 10 * 60 * 1000;
const minimumLead = 5 * 1000;
const ordinals = new Intl.PluralRules("en", { type: "ordinal" });

export const schedulePassed =
  "The scheduled time has passed. Go back and choose a future date and time.";

export function canScheduleAt(iso: string) {
  return Date.parse(iso) >= Date.now() + minimumLead;
}

// Ghost drops milliseconds from the live minimum when confirming a chosen time.
export function canConfirmWebPostSchedule(iso: string) {
  const minimum = Date.now() + minimumLead;
  return Date.parse(iso) >= minimum - (minimum % 1000);
}

export function normalizeScheduleTime(time: string) {
  const parts = /^(\d{1,2}):?(\d{2})$/.exec(time.trim());
  if (!parts || Number(parts[1]) > 23 || Number(parts[2]) > 59) return time;
  return `${parts[1].padStart(2, "0")}:${parts[2]}`;
}

export interface ScheduleFieldsValue {
  date: string;
  time: string;
  // A date edit reparses the held minute, including which occurrence of a fold to use.
  heldTime?: boolean;
}

function clockFormatter(timeZone: string) {
  return new Intl.DateTimeFormat("en-NZ", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

function siteClock(value: unknown) {
  if (typeof value !== "string") throw new Error("Invalid publication timezone.");
  try {
    return clockFormatter(value);
  } catch (error) {
    // Match auth/timezone.ts without changing a valid underscore in a city name.
    const key = (zone: string) => zone.toLowerCase().replaceAll("/", "_");
    const alias = Object.keys(getAllTimezones({ deprecated: true })).find(
      (zone) => key(zone) === key(value),
    );
    if (!alias) throw error;
    return clockFormatter(alias);
  }
}

export function scheduleClock({ settings }: SettingsResponse) {
  const saved = settings.find(({ key }) => key === "timezone");
  const clock = siteClock(saved?.value ?? "Etc/UTC");
  const { timeZone } = clock.resolvedOptions();
  const month = new Intl.DateTimeFormat("en", { timeZone, month: "long" });

  function parts(instant: number) {
    const { year, month, day, hour, minute, timeZoneName } = Object.fromEntries(
      clock.formatToParts(instant).map(({ type, value }) => [type, value]),
    );
    return {
      date: `${year.padStart(4, "0")}-${month}-${day}`,
      time: `${hour}:${minute}`,
      label: timeZoneName,
    };
  }

  function heldTimestamp(wall: number) {
    const localWall = (instant: number) => {
      const { date, time } = parts(instant);
      return Date.parse(`${date}T${time}Z`);
    };
    // Start with the preceding day's offset so a repeated minute selects
    // the first occurrence. Recheck for an offset change before this minute.
    const prior = wall - 86400000;
    const first = wall - (localWall(prior) - prior);
    if (!Number.isFinite(first)) return null;
    const jump = localWall(first) - wall;
    if (!Number.isFinite(jump)) return null;
    if (!jump) return new Date(first).toISOString();
    const second = first - jump;
    const actual = localWall(second);
    if (actual === wall) return new Date(second).toISOString();
    // In a gap the correction crosses back over the change. The first
    // candidate carries the held minute forward by exactly that jump.
    if (jump > 0 && actual === wall - jump) return new Date(first).toISOString();
    return null;
  }

  function timestamp({ date, time, heldTime }: ScheduleFieldsValue) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
    const iso = `${date}T${time}:00.000Z`;
    const wall = Date.parse(iso);
    if (!Number.isFinite(wall) || new Date(wall).toISOString() !== iso) return null;
    if (heldTime) return heldTimestamp(wall);

    // Start with the wall fields as UTC coordinates. Recheck the offset at the
    // resulting instant, which can be on the other side of a clock change.
    let instant = wall;
    for (let i = 0; i < 3; i++) {
      if (!Number.isFinite(instant)) return null;
      const local = parts(instant);
      if (local.date === date && local.time === time) return new Date(instant).toISOString();
      instant += wall - Date.parse(`${local.date}T${local.time}Z`);
    }
    return null;
  }

  function format(iso: string) {
    const instant = Date.parse(iso);
    const { date, time } = parts(instant);
    return `${Number(date.slice(8))} ${month.format(instant).slice(0, 3)} ${date.slice(0, 4)} at ${time}`;
  }

  function relative(iso: string) {
    const minutes = (Date.parse(iso) - Date.now()) / 60000;
    if (minutes < 1) return format(iso);
    if (minutes < 2) return "In a minute";
    if (minutes < 45) return `In ${Math.round(minutes)} minutes`;
    if (minutes < 90) return "In an hour";
    if (minutes < 22 * 60) return `In ${Math.round(minutes / 60)} hours`;
    if (minutes < 36 * 60) return "In a day";
    if (minutes < 26 * 1440) return `In ${Math.round(minutes / 1440)} days`;
    return format(iso);
  }

  function day(iso: string) {
    const instant = Date.parse(iso);
    const day = Number(parts(instant).date.slice(8));
    const suffixes = { one: "st", two: "nd", few: "rd", other: "th", zero: "th", many: "th" };
    return `${month.format(instant)} ${day}${suffixes[ordinals.select(day)]}`;
  }

  const offsetFormat = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "shortOffset" });

  function list(iso: string) {
    const instant = Date.parse(iso);
    const { date, time } = parts(instant);
    const offset = offsetFormat
      .formatToParts(instant)
      .find((part) => part.type === "timeZoneName")!
      .value.replace("GMT", "UTC")
      .replace(/^UTC\+0$/, "UTC");
    return `at ${time} (${offset}) on ${date.slice(8)} ${month.format(instant).slice(0, 3)} ${date.slice(0, 4)}`;
  }

  return {
    fields: (iso: string) => parts(Date.parse(iso)),
    defaultFields: () => parts(Date.now() + defaultLead),
    earliestFields: () => parts(Math.ceil((Date.now() + minimumLead) / 60000) * 60000),
    timestamp,
    format,
    relative,
    day,
    list,
  };
}

export type ScheduleClock = ReturnType<typeof scheduleClock>;

export function useScheduleClock(staffId: string) {
  const query = useQuery({
    ...publicationQuery(staffId),
    select: scheduleClock,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  // Paused refreshes also retain the previous data. Wait for a settled read.
  return query.isSuccess && query.fetchStatus === "idle" ? query.data : undefined;
}

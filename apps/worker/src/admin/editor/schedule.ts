const defaultLead = 10 * 60 * 1000;
const minimumLead = 5 * 1000;

export const schedulePassed =
  "The scheduled time has passed. Go back and choose a future date and time.";

export function canScheduleAt(iso: string) {
  return Date.parse(iso) >= Date.now() + minimumLead;
}

export function utcScheduleFields(iso: string) {
  // This publication's timezone is Etc/UTC, independently of the browser's.
  const timestamp = new Date(iso).toISOString();
  return { date: timestamp.slice(0, 10), time: timestamp.slice(11, 16) };
}

export type ScheduleFieldsValue = ReturnType<typeof utcScheduleFields>;

export function defaultSchedule() {
  return utcScheduleFields(new Date(Date.now() + defaultLead).toISOString());
}

export function earliestSchedule() {
  const minute = Math.ceil((Date.now() + minimumLead) / 60000) * 60000;
  return utcScheduleFields(new Date(minute).toISOString());
}

export function scheduleTimestamp({ date, time }: ScheduleFieldsValue) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const iso = `${date}T${time}:00.000Z`;
  const instant = new Date(iso);
  return Number.isFinite(instant.getTime()) && instant.toISOString() === iso ? iso : null;
}

export function normalizeScheduleTime(time: string) {
  const parts = /^(\d{1,2}):?(\d{2})$/.exec(time.trim());
  if (!parts || Number(parts[1]) > 23 || Number(parts[2]) > 59) return time;
  return `${parts[1].padStart(2, "0")}:${parts[2]}`;
}

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const monthFormat = new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" });
const ordinals = new Intl.PluralRules("en", { type: "ordinal" });

export function formatSchedule(iso: string) {
  return `${dateFormat.format(new Date(iso))} at ${utcScheduleFields(iso).time}`;
}

export function formatScheduleRelative(iso: string) {
  const minutes = (Date.parse(iso) - Date.now()) / 60000;
  if (minutes < 1) return formatSchedule(iso);
  if (minutes < 2) return "In a minute";
  if (minutes < 45) return `In ${Math.round(minutes)} minutes`;
  if (minutes < 90) return "In an hour";
  if (minutes < 22 * 60) return `In ${Math.round(minutes / 60)} hours`;
  if (minutes < 36 * 60) return "In a day";
  if (minutes < 26 * 1440) return `In ${Math.round(minutes / 1440)} days`;
  return formatSchedule(iso);
}

export function formatScheduleDay(iso: string) {
  const instant = new Date(iso);
  const day = instant.getUTCDate();
  const suffixes = { one: "st", two: "nd", few: "rd", other: "th", zero: "th", many: "th" };
  return `${monthFormat.format(instant)} ${day}${suffixes[ordinals.select(day)]}`;
}

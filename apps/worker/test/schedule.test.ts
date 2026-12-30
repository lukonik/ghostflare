import { afterEach, expect, test, vi } from "vitest";
import {
  canConfirmWebPostSchedule,
  canScheduleAt,
  scheduleClock,
} from "../src/admin/editor/schedule";

const clock = (value: string) => scheduleClock({ settings: [{ key: "timezone", value }] });

afterEach(() => {
  vi.useRealTimers();
});

test("UTC is explicit or the default for a loaded publication with no timezone", () => {
  for (const utc of [clock("Etc/UTC"), clock("UTC"), scheduleClock({ settings: [] })]) {
    const instant = "2027-01-01T00:05:00.000Z";
    const fields = { date: "2027-01-01", time: "00:05" };
    expect(utc.fields(instant)).toEqual({ ...fields, label: "UTC" });
    expect(utc.timestamp(fields)).toBe(instant);
    expect(utc.list(instant)).toBe("at 00:05 (UTC) on 01 Jan 2027");
  }
  expect(() => clock("Pacific/Unknown")).toThrow();
});

test.each([
  ["2027-04-03", "2027-04-02T11:35:00.000Z", "NZDT", "3rd", "+13"],
  // At 00:35 on transition day, the offset at 00:35 UTC differs from the chosen instant.
  ["2027-04-04", "2027-04-03T11:35:00.000Z", "NZDT", "4th", "+13"],
  ["2027-04-05", "2027-04-04T12:35:00.000Z", "NZST", "5th", "+12"],
])("Auckland midnight rollover on %s", (date, instant, label, ordinal, offset) => {
  const zone = clock("Pacific/Auckland");
  const fields = { date, time: "00:35" };
  expect(zone.timestamp(fields)).toBe(instant);
  expect(zone.fields(instant)).toEqual({ ...fields, label });
  expect(zone.day(instant)).toBe(`April ${ordinal}`);
  expect(zone.format(instant)).toBe(`${Number(date.slice(8))} Apr 2027 at 00:35`);
  expect(zone.list(instant)).toBe(`at 00:35 (UTC${offset}) on ${date.slice(8)} Apr 2027`);
});

test.each(["US/Eastern", "america/new_york", "America_New_York"])(
  "Resolve saved timezone spelling %s without losing the city underscore",
  (name) => {
    const zone = clock(name);
    const instant = "2028-01-01T04:40:00.000Z";
    const fields = { date: "2027-12-31", time: "23:40" };
    expect(zone.timestamp(fields)).toBe(instant);
    expect(zone.fields(instant)).toMatchObject(fields);
    expect(zone.day(instant)).toBe("December 31st");
  },
);

test("A fractional offset crosses the year boundary", () => {
  const zone = clock("Asia/Kathmandu");
  const fields = { date: "2027-01-01", time: "00:35" };
  const instant = "2026-12-31T18:50:00.000Z";
  expect(zone.timestamp(fields)).toBe(instant);
  expect(zone.fields(instant)).toMatchObject(fields);
  expect(zone.list(instant)).toBe("at 00:35 (UTC+5:45) on 01 Jan 2027");
});

test.each([
  ["Pacific/Auckland", "2027-09-25", "02:35", "2027-09-24T14:35:00.000Z", "02:35", "NZST"],
  ["Pacific/Auckland", "2027-09-26", "02:35", "2027-09-25T14:35:00.000Z", "03:35", "NZDT"],
  ["Pacific/Auckland", "2027-09-26", "04:35", "2027-09-25T15:35:00.000Z", "04:35", "NZDT"],
  ["Pacific/Auckland", "2027-04-03", "02:35", "2027-04-02T13:35:00.000Z", "02:35", "NZDT"],
  ["Pacific/Auckland", "2027-04-04", "02:35", "2027-04-03T13:35:00.000Z", "02:35", "NZDT"],
  ["Pacific/Auckland", "2027-04-04", "04:35", "2027-04-03T16:35:00.000Z", "04:35", "NZST"],
  ["Australia/Lord_Howe", "2027-10-03", "02:15", "2027-10-02T15:45:00.000Z", "02:45", "LHDT"],
  ["Australia/Lord_Howe", "2027-04-04", "01:45", "2027-04-03T14:45:00.000Z", "01:45", "LHDT"],
  ["UTC", "2028-02-29", "00:35", "2028-02-29T00:35:00.000Z", "00:35", "UTC"],
])("Hold the minute in %s on %s at %s", (name, date, time, instant, resolved, label) => {
  const zone = clock(name);
  expect(zone.timestamp({ date, time, heldTime: true })).toBe(instant);
  const fields = zone.fields(instant);
  expect(fields).toEqual({ date, time: resolved, label });
  expect(zone.timestamp({ ...fields, heldTime: true })).toBe(instant);
});

test("Entering a time on the target day retains the existing validation and occurrence", () => {
  const zone = clock("Pacific/Auckland");
  expect(zone.timestamp({ date: "2027-09-26", time: "02:35" })).toBeNull();
  expect(zone.timestamp({ date: "2027-04-04", time: "02:35" })).toBe("2027-04-03T14:35:00.000Z");
});

test("Reject impossible calendar days and times before applying the offset", () => {
  const zone = clock("Pacific/Auckland");
  for (const date of ["2027-02-29", "2027-04-31", "2027-13-01", "2027-1-1", ""]) {
    expect(zone.timestamp({ date, time: "00:35" })).toBeNull();
    expect(zone.timestamp({ date, time: "00:35", heldTime: true })).toBeNull();
  }
  for (const time of ["24:00", "23:60", "0:35", ""]) {
    expect(zone.timestamp({ date: "2027-04-04", time })).toBeNull();
    expect(zone.timestamp({ date: "2027-04-04", time, heldTime: true })).toBeNull();
  }
  expect(zone.timestamp({ date: "2028-02-29", time: "00:35" })).toBe("2028-02-28T11:35:00.000Z");
});

test("Lead time is absolute, the suggestion is ten minutes ahead and the minimum rounds up", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-04-02T10:59:55.000Z"));
  const zone = clock("Pacific/Auckland");
  expect(canScheduleAt("2027-04-02T10:59:59.999Z")).toBe(false);
  expect(canScheduleAt("2027-04-02T11:00:00.000Z")).toBe(true);
  expect(zone.defaultFields()).toMatchObject({ date: "2027-04-03", time: "00:09" });
  expect(zone.earliestFields()).toMatchObject({ date: "2027-04-03", time: "00:00" });
  vi.advanceTimersByTime(1);
  expect(canScheduleAt("2027-04-02T11:00:00.000Z")).toBe(false);
  expect(zone.earliestFields()).toMatchObject({ date: "2027-04-03", time: "00:01" });
});

test.each([
  ["2027-04-03", "2027-04-02T11:00:00.000Z"],
  ["2027-04-05", "2027-04-04T12:00:00.000Z"],
])("Recheck the whole-second minimum for a web post at Auckland midnight on %s", (date, iso) => {
  vi.useFakeTimers();
  const zone = clock("Pacific/Auckland");
  expect(zone.timestamp({ date, time: "00:00" })).toBe(iso);
  for (const elapsed of [499, 500]) {
    vi.setSystemTime(Date.parse(iso) - 4500);
    expect(canConfirmWebPostSchedule(iso)).toBe(true);
    vi.advanceTimersByTime(elapsed);
    expect(canConfirmWebPostSchedule(iso)).toBe(elapsed === 499);
  }
});

test("Confirm against the whole-second minimum even for a fractional or invalid target", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-04-02T10:59:55.500Z"));
  expect(canConfirmWebPostSchedule("2027-04-02T10:59:59.999Z")).toBe(false);
  expect(canConfirmWebPostSchedule("2027-04-02T11:00:00.000Z")).toBe(true);
  expect(canConfirmWebPostSchedule("invalid")).toBe(false);
});

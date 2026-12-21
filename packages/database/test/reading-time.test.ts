import { expect, test } from "vitest";
import { readingTime } from "../src/reading-time";

test("Content API reading time distinguishes absent HTML, short posts and illustrated articles", () => {
  expect(readingTime("", false)).toBeUndefined();
  expect(readingTime("<p>One short paragraph</p>", false)).toBe(0);
  expect(readingTime("<p>" + "water ".repeat(137) + "</p>", false)).toBe(0);
  expect(readingTime("<p>" + "water ".repeat(138) + "</p>", false)).toBe(1);
  expect(readingTime("<p>" + "海".repeat(275) + "</p>", false)).toBe(1);
  expect(readingTime("<p>" + "מים ".repeat(275) + "</p>", false)).toBe(1);
  const pictures = '<img src="/harbor.png" alt="On the water">'.repeat(2);
  expect(readingTime(pictures, false)).toBe(0);
  expect(readingTime(pictures, true)).toBe(1);
});

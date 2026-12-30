import { expect, test } from "vitest";
import { staffWebsite } from "../src/auth/directory";

test("a bare website with a dotted host and numeric port defaults to HTTP", () => {
  expect(staffWebsite.parse("avery.example.test:8080/about")).toBe(
    "http://avery.example.test:8080/about",
  );
  expect(staffWebsite.parse(" harbor-news.example.test:8443 ")).toBe(
    "http://harbor-news.example.test:8443",
  );
  expect(staffWebsite.parse("https://harbor-news.example.test:8443")).toBe(
    "https://harbor-news.example.test:8443",
  );
  const limit = "avery.example.test:8080/".padEnd(1993, "a");
  expect(staffWebsite.parse(limit)).toHaveLength(2000);
  expect(staffWebsite.safeParse(limit + "a").success).toBe(false);
});

test.each([
  "avery..example.test:8080",
  "avery-.example.test:8080",
  "avery.example.test:",
  "avery.example.test:80x/about",
  "avery.example.test:-1",
  "avery.example.test:65536",
  "ftp://avery.example.test:8080",
  "javascript:8080",
  "mailto:writer@example.test",
  "avery.example.test:8080@other.example.test",
  "writer:pass@avery.example.test:8080",
  "https://writer:pass@avery.example.test:8080/",
])("staff website validation refuses %s", (value) => {
  expect(staffWebsite.safeParse(value).success).toBe(false);
});

import { expect, test } from "vitest";
import { plansSource } from "../src/members/plans-source";

const origin = "https://ferry.example.test";

test("closing plans returns to a Source path without replaying a query or fragment", () => {
  expect(plansSource(origin + "/?from=test#/portal/account/plans", origin)).toBe("/");
  expect(plansSource(origin + "/harbor-notes/?from=home", origin)).toBe("/harbor-notes/");
  const path = "/" + encodeURIComponent("東京") + "/";
  expect(plansSource(origin + path, origin)).toBe(path);
});

test("closing plans stays in Portal without a local publication path", () => {
  for (const source of [
    "",
    "invalid",
    "https://other.example.test/article/",
    origin + "/ghost/",
    origin + "/GHOST/",
    origin + "/feed/",
    origin + "/rss/",
    origin + "/amp/",
    origin + "/unsubscribe/",
    origin + "/members/portal/",
    origin + "//other.example.test/",
    origin + "/a%2Fb/",
    origin + "/%ff/",
  ]) {
    expect(plansSource(source, origin), source).toBeNull();
  }
});

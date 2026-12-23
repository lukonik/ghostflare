import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { checkRemediation } from "./remediation.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const saved = JSON.parse(read("../manifest.json"));
const published = new Set(
  [...read("evidence.md").matchAll(/parity\/test\/([\w-]+\.test\.ts)\)/g)].map((m) => m[1]),
);
const files = readdirSync(new URL("../../packages/parity/test/", import.meta.url)).filter((f) =>
  f.endsWith(".test.ts"),
);
const check = (modules = saved.modules, tests = files) =>
  checkRemediation(modules, tests, published, new Set(["G12g"]));

test("pending publication preserves the original scenarios, operations and files", () => {
  const modules = check();
  assert.equal(published.size, 66);
  assert.equal(modules.flatMap(({ work }) => work.operations ?? []).length, 359);
  assert.ok(modules.every(({ work }) => work.issues.every((n) => n >= 7 && n <= 43)));
});

test("an unassigned issue or misattributed operation fails independently", () => {
  const modules = structuredClone(saved.modules);
  const { work } = modules.find((m) => m.id === "ghost");
  work.issues = work.issues.filter((n) => n !== 46);
  assert.throws(() => check(modules), /assignment #46/);
  work.issues.push(46);
  const op = work.operations.find((o) => o.issues?.includes(46));
  op.issues = [19];
  assert.throws(() => check(modules), /Save private settings/);
  op.issues = [46];
  op.path = "ghost/package.json";
  assert.throws(() => check(modules), /Save private settings/);
});

test("the new comparison cannot replace a published test or hide another file", () => {
  const without = (name) => files.filter((file) => file !== name);
  assert.throws(() => check(undefined, without("private-site.test.ts")), /private-site/);
  assert.throws(() => check(undefined, without("settings-api.test.ts")), /published comparison/);
  assert.throws(() => check(undefined, [...files, "unassigned.test.ts"]), /published comparison/);
});

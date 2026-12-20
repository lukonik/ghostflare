import assert from "node:assert/strict";
import test from "node:test";
import { analyzeGraph } from "./graph.mjs";

const node = (id, ...dependencies) => ({ id, dependencies });

test("orders independent paths and reports cycles, missing edges and downstream blocks", () => {
  const nodes = [
    node("z", "b"),
    node("a", "b"),
    node("b", "a"),
    node("self", "self"),
    node("lost", "absent"),
    node("down", "lost", "z"),
    node("root"),
    node("other"),
    node("leaf", "root", "other"),
  ];
  const expected = {
    waves: [["other", "root"], ["leaf"]],
    cycles: [["a", "b"], ["self"]],
    missing: [{ id: "lost", dependency: "absent" }],
    blocked: ["a", "b", "down", "lost", "self", "z"],
  };
  assert.deepEqual(analyzeGraph(nodes), expected);
  assert.deepEqual(
    analyzeGraph(
      [...nodes].reverse().map(({ id, dependencies }) => ({
        id,
        dependencies: [...dependencies].reverse(),
      })),
    ),
    expected,
  );
});

test("rejects duplicate source IDs", () => {
  assert.throws(() => analyzeGraph([node("a"), node("a", "b")]), /Duplicate source ID: a/);
});

test("handles empty input and repeated dependency edges", () => {
  assert.deepEqual(analyzeGraph([]), { waves: [], cycles: [], missing: [], blocked: [] });
  assert.deepEqual(analyzeGraph([node("a", "missing", "missing")]).missing, [
    { id: "a", dependency: "missing" },
  ]);
});

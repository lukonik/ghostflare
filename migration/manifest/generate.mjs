import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { format } from "oxfmt";
import { digest, inventory, moduleTable } from "../inventory/generate.mjs";
import { analyzeGraph } from "./graph.mjs";

const manifestFile = new URL("../manifest.json", import.meta.url);
const read = (file) => readFileSync(file, "utf8").replaceAll("\r\n", "\n");
const text = (value) => typeof value === "string" && value.trim() !== "";
const classifications = ["port", "reuse", "adapt", "replace", "retire"];

function dependencies(pkg, providers) {
  const runtime = [];
  const development = [];
  const external = {};
  for (const [kind, entries] of Object.entries(pkg.dependencies)) {
    const local = kind === "devDependencies" ? development : runtime;
    external[kind] = 0;
    for (const [name, spec] of entries) {
      if (spec.startsWith("workspace:")) {
        // Keep an unresolved reference in the graph. Dropping it would unlock its callers.
        local.push(providers.get(name) ?? `workspace:${name}`);
      } else {
        external[kind]++;
      }
    }
  }
  return { runtime: runtime.sort(), development: development.sort(), external };
}

function fullyAssigned(work) {
  return work.issues?.length > 0 && !work.operations?.some((op) => op.issues?.length === 0);
}

function validateWork(id, work, files, register, pending, problems) {
  const problem = (message) => problems.push(`${id}: ${message}`);
  const list = (key, valid) => {
    if (!Array.isArray(work[key]) || !work[key].every(valid)) problem(`invalid or missing ${key}`);
  };
  list("issues", (n) => Number.isSafeInteger(n) && n > 0);
  list("gaps", (gap) => register.has(gap));
  list("evidence", text);
  list("review", text);
  if (!["planned", "in-progress", "blocked", "complete"].includes(work.status)) {
    problem("invalid or missing status");
  }
  if (work.operations !== undefined && !Array.isArray(work.operations)) {
    problem("invalid operations");
    return;
  }
  for (const unit of [work, ...(work.operations ?? [])]) {
    if (unit !== work && (!text(unit.operation) || files.get(unit.path)?.module !== id)) {
      problem(`unknown operation or wrong source owner for ${unit.path}`);
    }
    if (unit !== work) {
      for (const key of ["gaps", "issues"]) {
        if (
          unit[key] !== undefined &&
          (!Array.isArray(unit[key]) || !unit[key].every((v) => work[key]?.includes(v)))
        ) {
          problem(`invalid ${key} for ${unit.operation}`);
        }
      }
    }
    const field = unit.classification === "retire" ? "rationale" : "target";
    if (!text(unit[field])) problem(`missing ${field} for ${unit.operation ?? id}`);
    if (unit.classification === null) {
      if (!text(unit.decisionNeeded) || !(unit.gaps ?? work.gaps)?.length)
        problem("unexplained open decision");
      pending.push({
        id,
        ...(unit === work ? {} : { path: unit.path, operation: unit.operation }),
      });
    } else if (!classifications.includes(unit.classification)) {
      problem(`invalid or missing classification for ${unit.operation ?? id}`);
    }
  }
  if (work.status === "complete") {
    if (!fullyAssigned(work)) problem("unassigned work cannot be marked complete");
    if (pending.some((p) => p.id === id) || !work.evidence?.length || !work.review?.length) {
      problem("completion requires settled decisions, evidence and independent review");
    }
  }
}

// Only work records are hand-maintained. Match by directory, never by package name or row order.
export function reconcile(index, records, register) {
  const problems = [];
  const pending = [];
  const byId = new Map();
  for (const { id, work } of records) {
    if (byId.has(id)) problems.push(`Duplicate entry: ${id}`);
    byId.set(id, work);
  }
  const files = new Map(index.files.map((f) => [f.path, f]));
  const packages = new Map(index.packages.map((p) => [p.dir || "(root)", p]));
  const providers = new Map(index.packages.filter((p) => p.workspace).map((p) => [p.name, p.dir]));
  const modules = index.modules.map(({ id, paths, tests }) => {
    const pkg = packages.get(id);
    const work = byId.get(id);
    byId.delete(id);
    if (!work) problems.push(`Missing entry: ${id}`);
    else validateWork(id, work, files, register, pending, problems);
    return { id, source: pkg.path, paths, tests, dependencies: dependencies(pkg, providers), work };
  });
  for (const id of byId.keys()) problems.push(`Unknown entry: ${id}`);

  const gitlinks = index.files
    .filter((f) => f.gitlink)
    .map(({ path, oid, module }) => {
      if (!modules.find((m) => m.id === module)?.work?.operations?.some((o) => o.path === path)) {
        problems.push(`Missing gitlink decision: ${path}`);
      }
      return { path, oid, module };
    });
  const nodes = modules.map(({ id, dependencies: { runtime, development } }) => ({
    id,
    dependencies: [...runtime, ...development],
  }));
  const graph = analyzeGraph(nodes);
  for (const { id, dependency } of graph.missing)
    problems.push(`${id}: missing dependency ${dependency}`);
  for (const cycle of graph.cycles) problems.push(`Dependency cycle: ${cycle.join(", ")}`);
  const ids = (predicate) => modules.filter(predicate).map((m) => m.id);
  // A signal is a lead for source review, including browser and build code.
  // Count a path only once even if it matches several lexical patterns.
  const signalPaths = {};
  for (const f of index.files) {
    if (!f.test && !f.fixture && !f.generated && Object.keys(f.signals ?? {}).length) {
      signalPaths[f.module] = (signalPaths[f.module] ?? 0) + 1;
    }
  }
  const gaps = {
    register: Object.fromEntries(
      [...register].map((gap) => [gap, ids((m) => m.work?.gaps?.includes(gap))]),
    ),
    pending,
    unassigned: ids((m) => !m.work?.issues?.length),
    unassignedOperations: modules.flatMap(({ id, work }) =>
      (Array.isArray(work?.operations) ? work.operations : [])
        .filter((op) => op.issues?.length === 0)
        .map(({ path, operation }) => ({ id, path, operation })),
    ),
    noTestPaths: ids((m) => !m.tests),
    signalPaths,
  };
  for (const [gap, owners] of Object.entries(gaps.register)) {
    if (!owners.length) problems.push(`Unmapped gap or exception: ${gap}`);
  }

  const counts = {
    paths: modules.reduce((n, m) => n + m.paths, 0),
    modules: modules.length,
    workspace: providers.size,
    runtimeEdges: modules.reduce((n, m) => n + m.dependencies.runtime.length, 0),
    developmentEdges: modules.reduce((n, m) => n + m.dependencies.development.length, 0),
    externalDeclarations: modules.reduce(
      (n, m) => n + Object.values(m.dependencies.external).reduce((a, b) => a + b, 0),
      0,
    ),
    complete: ids((m) => m.work?.status === "complete").length,
  };
  const manifest = {
    pin: index.summary.pin,
    inventorySha256: digest(index),
    counts,
    gitlinks,
    graph,
    gaps,
    modules,
  };
  return { manifest, problems };
}

export function nextModules({ modules, graph, gaps }) {
  const byId = new Map(modules.map((m) => [m.id, m]));
  const complete = new Set();
  const candidates = [];
  for (const id of graph.waves.flat()) {
    const { work, dependencies } = byId.get(id);
    if (![...dependencies.runtime, ...dependencies.development].every((d) => complete.has(d)))
      continue;
    if (!fullyAssigned(work) || gaps.pending.some((p) => p.id === id)) continue;
    if (work.status === "complete") complete.add(id);
    else if (work.status !== "blocked") candidates.push(id);
  }
  return candidates;
}

export function loadBaseline() {
  const index = inventory();
  if (moduleTable(index) !== read(new URL("../inventory/modules.tsv", import.meta.url))) {
    throw new Error("Inventory differs from modules.tsv. Reconcile Phase 1 before regenerating.");
  }
  const register = new Set(
    [...read(new URL("../gaps.md", import.meta.url)).matchAll(/^### ([GX]\d+)$/gm)].map(
      (m) => m[1],
    ),
  );
  return { index, register };
}

export async function generate({ index, register }, file, write = false) {
  const previous = read(file);
  const saved = JSON.parse(previous);
  // JSON.parse keeps only the last occurrence of a duplicate field. In valid JSON
  // every colon outside a string denotes one field, even for escaped key names.
  const fields = (json) => json.replace(/"(?:[^"\\]|\\.)*"/g, "").split(":").length - 1;
  if (fields(previous) !== fields(JSON.stringify(saved))) {
    throw new Error("Duplicate JSON field. Merge the entries before regenerating.");
  }
  if (saved.pin !== index.summary.pin || saved.inventorySha256 !== digest(index)) {
    throw new Error("Baseline changed. Review saved decisions and evidence before reusing them.");
  }
  const { manifest, problems } = reconcile(index, saved.modules, register);
  if (problems.length) throw new Error(problems.join("\n"));
  const { code, errors } = await format("manifest.json", JSON.stringify(manifest, null, 2));
  if (errors.length) throw new Error(errors.map((e) => e.message).join("\n"));
  if (previous !== code) {
    if (!write) throw new Error("Stale manifest. Inspect the changes and regenerate with --write.");
    if (previous !== read(file)) throw new Error("Manifest changed while checking it. Retry.");
    const temp = new URL(`manifest-${process.pid}.tmp`, file);
    writeFileSync(temp, code, { flag: "wx" });
    renameSync(temp, file);
  }
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && args[0] !== "--write")) {
    throw new Error("Usage: node migration/manifest/generate.mjs [--write]");
  }
  const manifest = await generate(loadBaseline(), manifestFile, args.includes("--write"));
  const { counts, graph, gaps } = manifest;
  console.log(
    JSON.stringify(
      {
        ...counts,
        waves: graph.waves.map((wave) => wave.length),
        cycles: graph.cycles,
        missing: graph.missing,
        pending: gaps.pending,
        unassigned: gaps.unassigned,
        unassignedOperations: gaps.unassignedOperations,
        noTestPaths: gaps.noTestPaths.length,
        signalPaths: Object.values(gaps.signalPaths).reduce((a, b) => a + b, 0),
        dependencyCandidates: nextModules(manifest),
      },
      null,
      2,
    ),
  );
}

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { posix } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const PIN = "a52d8d396e3f39618fc704244f0bf5e925f25dd5";
const upstream = fileURLToPath(new URL("../../upstream/ghost/", import.meta.url));
const output = new URL("../../reference/.local/", import.meta.url);
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const git = (args, input) =>
  execFileSync("git", ["-C", upstream, ...args], {
    input,
    maxBuffer: 512 * 1024 * 1024,
    encoding: input ? undefined : "utf8",
    env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
  });

export function parseTree(raw) {
  return raw
    .split("\0")
    .filter(Boolean)
    .map((entry) => {
      const match = /^(\d+) (\w+) ([a-f0-9]+)\t([\s\S]+)$/.exec(entry);
      if (!match) throw new Error("Invalid Git tree entry");
      const [, mode, type, oid, path] = match;
      return { path, mode, type, oid };
    })
    .sort((a, b) => compare(a.path, b.path));
}

function blobs(entries) {
  const ids = [...new Set(entries.map((e) => e.oid))].sort(compare);
  if (!ids.length) return new Map();
  const raw = git(["cat-file", "--batch"], Buffer.from(ids.join("\n") + "\n"));
  const result = new Map();
  let offset = 0;
  for (const id of ids) {
    const end = raw.indexOf(10, offset);
    const header = raw.subarray(offset, end).toString().split(" ");
    if (end < 0 || header[0] !== id || header[1] !== "blob")
      throw new Error("Invalid Git blob response");
    const size = Number(header[2]);
    if (!Number.isSafeInteger(size) || size < 0 || end + size + 1 >= raw.length)
      throw new Error("Invalid blob size");
    result.set(id, raw.subarray(end + 1, end + 1 + size).toString("utf8"));
    offset = end + size + 2;
  }
  if (offset !== raw.length) throw new Error("Unexpected trailing blob data");
  return result;
}

export function classify(path, mode) {
  const gitlink = mode === "160000";
  const source = /\.[cm]?[jt]sx?$/i.test(path);
  // Ghost's schema fixtures run on publication creation. The test-data
  // workspace also contains runnable specs and builders, not just samples.
  const spec = /\.(test|spec)\.[cm]?[jt]sx?$/i.test(path);
  const fixture =
    !spec &&
    !path.startsWith("ghost/core/server/data/schema/fixtures/") &&
    (/(^|\/)(__fixtures__|fixtures?|snapshots?|__snapshots__)(\/|$)/i.test(path) ||
      /\.snap$/i.test(path));
  const test =
    source && !fixture && (spec || /(^|\/)(__tests__|tests?|specs?|e2e)(\/|$)/i.test(path));
  const generated =
    /(^|\/)(generated|__generated__|dist|assets\/built)(\/|$)|\.(generated|gen|min)\./i.test(path);
  return { gitlink, fixture, test, spec, generated, source };
}

// Static indicators are deliberately lexical. They require human verification.
export function signals(source) {
  const patterns = {
    filesystem:
      /(?:node:)?(?:fs(?:\/promises)?|path)['"]|\b(?:readFile|writeFile|createReadStream|createWriteStream|readdir|mkdir)\b/g,
    process:
      /(?:node:)?child_process['"]|\b(?:spawn|execFile|execSync|process\.env|process\.cwd)\b/g,
    database: /\b(?:knex|sqlite3?|mysql2?|bookshelf|objection)\b/gi,
    network: /\b(?:fetch|https?\.request|axios|WebSocket|net\.connect)\b/g,
    native: /\b(?:sharp|bcrypt|argon2|canvas|better-sqlite3)\b/g,
    dynamic: /\b(?:eval|new Function|require\.resolve|import\s*\(|require\s*\(\s*[^'"])/g,
  };
  return Object.fromEntries(
    Object.entries(patterns)
      .map(([key, re]) => [key, [...source.matchAll(re)].length])
      .filter(([, n]) => n),
  );
}

export function discoverEntries(source, test) {
  const found = [];
  const re = test
    ? /\b(describe|it|test)(?:\.(?:only|skip|each|fixme))?\s*\(\s*(['"`])((?:\\.|[^\\\r\n])*?)\2/g
    : /\b(?:app|router|api|server)\.(get|post|put|patch|delete|use|head|options|all)\s*\(\s*(['"`])((?:\\.|[^\\\r\n])*?)\2/g;
  let line = 1;
  let offset = 0;
  for (const match of source.matchAll(re)) {
    line += source.slice(offset, match.index).split("\n").length - 1;
    offset = match.index;
    found.push({ line, kind: match[1], label: match[3] });
  }
  return found;
}

function packageOwner(path, packageDirs) {
  let dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  while (!packageDirs.has(dir) && dir)
    dir = dir.includes("/") ? dir.slice(0, dir.lastIndexOf("/")) : "";
  return dir;
}

// Only the packages list is interpreted. Fail if its simple quoted glob syntax changes.
export function workspacePatterns(yaml) {
  const match = /^packages:\s*\r?\n((?:[ \t]+-\s+[^\n]+\r?\n)+)/m.exec(yaml);
  if (!match) throw new Error("Cannot read workspace packages");
  return match[1]
    .trimEnd()
    .split(/\r?\n/)
    .map((line) => {
      const item = /^\s*-\s+'([^']+)'\s*$/.exec(line);
      if (!item) throw new Error("Unsupported workspace pattern: " + line);
      return item[1];
    });
}

function workspaceMatch(dir, patterns) {
  const matches = (pattern) => posix.matchesGlob(dir, pattern);
  return (
    patterns.some((p) => !p.startsWith("!") && matches(p)) &&
    !patterns.some((p) => p.startsWith("!") && matches(p.slice(1)))
  );
}

export function inventory() {
  const head = git(["rev-parse", "HEAD"]).trim();
  const tag = git(["rev-parse", "refs/tags/v6.85.0^{commit}"]).trim();
  if (head !== PIN || tag !== PIN)
    throw new Error(`Pin mismatch: HEAD ${head}, tag ${tag}, expected ${PIN}`);
  const tree = parseTree(git(["ls-tree", "-rz", "--full-tree", PIN])).map((e) => ({
    ...e,
    ...classify(e.path, e.mode),
  }));
  const scan = (e) => e.type === "blob" && e.source && !e.fixture && !e.generated;
  const selected = tree.filter(
    (e) =>
      e.type === "blob" &&
      (/(^|\/)package\.json$/.test(e.path) || e.path === "pnpm-workspace.yaml" || scan(e)),
  );
  const content = blobs(selected);
  const read = (e) => content.get(e.oid);
  const packages = tree
    .filter((e) => e.type === "blob" && /(^|\/)package\.json$/.test(e.path))
    .map((e) => {
      const json = JSON.parse(read(e));
      const dir = e.path === "package.json" ? "" : e.path.slice(0, -"/package.json".length);
      const dependencies = {};
      for (const kind of [
        "dependencies",
        "optionalDependencies",
        "peerDependencies",
        "devDependencies",
      ]) {
        dependencies[kind] = Object.entries(json[kind] ?? {}).sort(([a], [b]) => compare(a, b));
      }
      return {
        dir,
        path: e.path,
        name: json.name ?? null,
        private: json.private ?? false,
        dependencies,
      };
    });
  const workspaceFile = tree.find((e) => e.path === "pnpm-workspace.yaml");
  if (!workspaceFile) throw new Error("Missing workspace definition");
  const patterns = workspacePatterns(read(workspaceFile));
  for (const pkg of packages) pkg.workspace = pkg.dir !== "" && workspaceMatch(pkg.dir, patterns);
  const workspaceNames = new Set(packages.filter((p) => p.workspace).map((p) => p.name));
  if (
    workspaceNames.size !== packages.filter((p) => p.workspace).length ||
    workspaceNames.has(null)
  ) {
    throw new Error("Duplicate or unnamed workspace package");
  }
  for (const pkg of packages) {
    pkg.runtime = ["dependencies", "optionalDependencies", "peerDependencies"].flatMap((kind) =>
      pkg.dependencies[kind].map(([name, spec]) => ({
        kind,
        name,
        spec,
        provider: spec.startsWith("workspace:")
          ? "workspace"
          : workspaceNames.has(name)
            ? "workspace-name"
            : "external-or-protocol",
      })),
    );
  }
  const packageDirs = new Set(packages.map((p) => p.dir));
  if (!packageDirs.has("")) throw new Error("Missing root package");
  const modules = new Map();
  const files = tree.map((e) => {
    const owner = packageOwner(e.path, packageDirs);
    const id = owner || "(root)";
    const module = modules.get(id) ?? {
      id,
      paths: 0,
      tests: 0,
      fixtures: 0,
      generated: 0,
      gitlinks: 0,
      signals: {},
      entries: 0,
    };
    module.paths++;
    if (e.test) module.tests++;
    if (e.fixture) module.fixtures++;
    if (e.generated) module.generated++;
    if (e.gitlink) module.gitlinks++;
    const source = scan(e) ? read(e) : null;
    if (source === undefined) throw new Error("Missing source blob: " + e.path);
    const risk = source === null ? {} : signals(source);
    const entries = source === null ? [] : discoverEntries(source, e.test);
    for (const [key, count] of Object.entries(risk))
      module.signals[key] = (module.signals[key] ?? 0) + count;
    module.entries += entries.length;
    modules.set(id, module);
    return { ...e, module: id, signals: risk, entries };
  });
  const grouped = [...modules.values()].sort((a, b) => compare(a.id, b.id));
  const count = (key) => files.filter((f) => f[key]).length;
  const total = (key) => packages.reduce((n, p) => n + p.dependencies[key].length, 0);
  const indexed = new Set(files.map((f) => f.path));
  const coverage = {
    missing: tree.filter((e) => !indexed.has(e.path)).length,
    duplicates: files.length - indexed.size,
    groupedPaths: grouped.reduce((n, m) => n + m.paths, 0),
  };
  if (
    coverage.missing ||
    coverage.duplicates ||
    coverage.groupedPaths !== files.length ||
    files.some((f) => !modules.has(f.module)) ||
    modules.size !== packages.length
  )
    throw new Error("Inventory coverage failed");
  const candidates = (test) =>
    files.filter((f) => f.test === test).reduce((n, f) => n + f.entries.length, 0);
  const summary = {
    pin: PIN,
    trackedPaths: files.length,
    modules: grouped.length,
    packageManifests: packages.length,
    workspacePackages: packages.filter((p) => p.workspace).length,
    sourcePaths: count("source"),
    testPaths: count("test"),
    specPaths: count("spec"),
    fixturePaths: count("fixture"),
    generatedPaths: count("generated"),
    gitlinks: count("gitlink"),
    dependencyDeclarations: Object.fromEntries(
      ["dependencies", "optionalDependencies", "peerDependencies", "devDependencies"].map((k) => [
        k,
        total(k),
      ]),
    ),
    runtimeDependencyNames: new Set(packages.flatMap((p) => p.runtime.map((d) => d.name))).size,
    testCandidates: candidates(true),
    routeCandidates: candidates(false),
    coverage,
  };
  return { summary, patterns, packages, modules: grouped, files };
}

export function digest(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

// Publish aggregate counts only. Keep upstream test titles and routes local.
export function moduleTable({ modules, packages }) {
  const rows = [
    [
      "Directory",
      "Workspace",
      "Paths",
      "Tests",
      "Fixtures",
      "Generated",
      "Gitlinks",
      "Runtime declarations",
    ],
  ];
  const owners = new Map(packages.map((pkg) => [pkg.dir || "(root)", pkg]));
  for (const { id, paths, tests, fixtures, generated, gitlinks } of modules) {
    const owner = owners.get(id);
    rows.push([
      id,
      owner.workspace,
      paths,
      tests,
      fixtures,
      generated,
      gitlinks,
      owner.runtime.length,
    ]);
  }
  return rows.map((row) => row.join("\t")).join("\n") + "\n";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.some((a) => !["--details", "--table"].includes(a)))
    throw new Error("Usage: node migration/inventory/generate.mjs [--details] [--table]");
  const result = inventory();
  if (args.includes("--table"))
    writeFileSync(new URL("modules.tsv", import.meta.url), moduleTable(result));
  if (args.includes("--details")) {
    mkdirSync(output, { recursive: true });
    writeFileSync(new URL("inventory.json", output), JSON.stringify(result, null, 2) + "\n");
  }
  console.log(JSON.stringify({ ...result.summary, sha256: digest(result) }, null, 2));
}

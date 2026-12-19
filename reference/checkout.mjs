import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const remote = "https://github.com/TryGhost/Ghost.git";
const tag = "v6.85.0";
const expected = "a52d8d396e3f39618fc704244f0bf5e925f25dd5";
const directory = fileURLToPath(new URL("../upstream/ghost", import.meta.url));

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

function verify(source, revision) {
  if (revision !== expected) {
    throw new Error(`${source} expected ${expected}, got ${revision}. Stop and check ADR 0005.`);
  }
}

const ref = `refs/tags/${tag}`;
const refs = git("ls-remote", "--exit-code", "--tags", remote, ref, `${ref}^{}`);
const commits = new Map(refs.split(/\r?\n/).map((line) => line.split("\t").reverse()));
verify(tag, commits.get(`${ref}^{}`) ?? commits.get(ref));

const fresh = !existsSync(directory);
if (fresh) {
  git(
    "clone",
    "--config",
    "core.longpaths=true",
    "--depth=1",
    "--no-checkout",
    "--branch",
    tag,
    remote,
    directory,
  );
}
if (!existsSync(`${directory}/.git`)) {
  throw new Error("Expected a separate Git checkout at upstream/ghost.");
}

// Check the fetched tag and HEAD again before writing the worktree.
verify("Local tag", git("-C", directory, "rev-parse", `${ref}^{commit}`));
verify("HEAD", git("-C", directory, "rev-parse", "HEAD"));
if (fresh) {
  git("-C", directory, "checkout", "--detach", expected);
}
if (git("-C", directory, "status", "--porcelain")) {
  throw new Error("Existing changes at upstream/ghost. Preserve them and use a clean checkout.");
}
console.log(`Verified Ghost ${tag} at ${expected} in upstream/ghost`);

#!/usr/bin/env node
// Moves an app's code on this computer to a published version's tag and rebuilds it. check.mjs starts it
// detached; the app's "Reintentar" button starts it too.
//
//   update.mjs <id> --version X
//
// Builds exactly tag vX (origin/main may already have commits that are not a version yet). Writes each step
// to status/<id>.json and everything the commands print to logs/<id>-<X>-<date>.log. One update per app at a
// time (locks/<id>.lock). Never retries by itself.
import fs from "node:fs";
import path from "node:path";
import { git, run, tryGit } from "../lib/git.mjs";
import { readFicha } from "../lib/ficha.mjs";
import { homeDir, readConfig } from "../lib/home.mjs";
import { acquireLock, releaseLock } from "../lib/lock.mjs";
import { blockReason, needsDeps, repoState } from "../lib/repo-state.mjs";
import { readStatus, writeStatus } from "../lib/status.mjs";

const FETCH_TIMEOUT = 120000;
const DEFAULT_REBUILD = ["node", "scripts/release.mjs", "--misma"];

const argv = process.argv.slice(2);
const id = argv[0];
const version = argv[argv.indexOf("--version") + 1];
const home = homeDir();
const cfg = readConfig(home);
const repo = cfg.apps?.[id]?.repo;
if (!id || !version || !repo || !cfg.versionsRepo) process.exit(0);
if (!acquireLock(home, id)) process.exit(0); // another update of this app is running

const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const prev = readStatus(home, id);
const stamp = now().replace(/[-:]/g, "").replace("T", "-").slice(0, 13);
const log = path.join(home, "logs", `${id}-${version}-${stamp}.log`);
const base = { id, version, current: prev?.current, changes: prev?.changes ?? [], startedAt: now(), log };
const step = (state, extra = {}) => writeStatus(home, id, { ...base, state, checkedAt: now(), ...extra });
const note = (line) => fs.appendFileSync(log, `\n== ${line}\n`);

/** The update itself; every early stop is a `return`, so the lock below is always released. */
function work() {
  // Two checks at once: the second update finds the work already done.
  if (prev?.version === version && prev.state === "installed") return;
  fs.mkdirSync(path.dirname(log), { recursive: true });
  note(`Actualizar ${id} a ${version} en ${repo}`);

  step("pulling");
  const fetched = tryGit(repo, ["fetch", "-q", "origin", "--tags"], { timeoutMs: FETCH_TIMEOUT });
  if (!fetched.ok) {
    note(fetched.err);
    step("failed", { reason: "fetch", finishedAt: now() });
    return;
  }
  // Time passed since the check: look again before touching anything.
  const state = repoState(repo, `v${version}`);
  const blocked = state.hasTag ? blockReason(state) : { reason: "no-tag" };
  if (blocked) {
    note(`No se toca: ${JSON.stringify(blocked)}`);
    step("blocked", blocked);
    return;
  }
  const oldHead = git(repo, "rev-parse", "HEAD");
  const merged = tryGit(repo, ["merge", "--ff-only", "-q", `v${version}`]);
  note(`git merge --ff-only v${version}\n${merged.out}\n${merged.err}`);
  if (!merged.ok) {
    step("failed", { reason: "merge", finishedAt: now() });
    return;
  }
  const conf = JSON.parse(fs.readFileSync(path.join(repo, "src-tauri", "tauri.conf.json"), "utf8"));
  if (conf.version !== version) {
    note(`tauri.conf.json dice ${conf.version}, se esperaba ${version}`);
    step("failed", { reason: "version-mismatch", finishedAt: now() });
    return;
  }

  const env = { ...process.env, CARGO_BUILD_JOBS: "2" };
  if (needsDeps(repo, oldHead, git(repo, "rev-parse", "HEAD"))) {
    step("deps");
    note("npm ci");
    // npm is npm.cmd on Windows: Node 22 only starts .cmd files through a shell (fixed arguments).
    const windows = process.platform === "win32";
    if (run(windows ? "npm.cmd" : "npm", ["ci"], { cwd: repo, env, log, shell: windows }) !== 0) {
      step("failed", { reason: "deps", finishedAt: now() });
      return;
    }
  }

  step("building");
  const rebuild = readFicha(cfg.versionsRepo, id)?.rebuild ?? DEFAULT_REBUILD;
  const [cmd, ...args] = rebuild[0] === "node" ? [process.execPath, ...rebuild.slice(1)] : rebuild;
  note(rebuild.join(" "));
  if (run(cmd, args, { cwd: repo, env, log }) !== 0) {
    step("failed", { reason: "build", finishedAt: now() });
    return;
  }
  // A build that rewrites tracked files would block every later check as "uncommitted changes".
  const dirty = git(repo, "status", "--porcelain", "--untracked-files=no");
  if (dirty) {
    note(`Quedaron archivos modificados después de compilar:\n${dirty}`);
    step("failed", { reason: "dirty-after-build", finishedAt: now() });
    return;
  }
  note("Listo.");
  step("installed", { finishedAt: now() });
}

try {
  work();
} catch (e) {
  try {
    note(String(e?.stack ?? e));
  } catch {
    /* the log folder itself failed */
  }
  step("failed", { reason: "error", finishedAt: now() });
} finally {
  releaseLock(home, id);
}

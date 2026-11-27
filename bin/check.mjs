#!/usr/bin/env node
// Runs when an app opens: is there a newer published version, and may this computer update to it?
//
//   check.mjs <id> --current <running version>
//
// The answer goes to status/<id>.json in the local folder (the app reads it). When the app's code here
// is clean, it starts update.mjs, which keeps going if the app closes (on Windows this check waits for it).
// Always exits 0: a check that can't run just leaves a status the app shows nothing for.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isNetworkError, tryGit } from "../lib/git.mjs";
import { readFicha } from "../lib/ficha.mjs";
import { currentPlatform, homeDir, readConfig } from "../lib/home.mjs";
import { isLocked, releaseLock, waitForLock } from "../lib/lock.mjs";
import { blockReason, repoState } from "../lib/repo-state.mjs";
import { readStatus, writeStatus } from "../lib/status.mjs";
import { compareVersions } from "../lib/version.mjs";

const PULL_TIMEOUT = 15000;
const FETCH_TIMEOUT = 60000;
/** Checks run one at a time (two app windows, or two apps opened together, share the clones). */
const CHECK_WAIT = 2 * (PULL_TIMEOUT + FETCH_TIMEOUT);

const argv = process.argv.slice(2);
const id = argv[0];
const current = argv[argv.indexOf("--current") + 1];
const home = homeDir();
const cfg = readConfig(home);
if (!id || !current || !cfg.versionsRepo) process.exit(0);
// Two git fetches at once in the same clone fail ("cannot lock ref"): wait for the other check to finish.
if (!(await waitForLock(home, "check", CHECK_WAIT))) process.exit(0);
process.on("exit", () => releaseLock(home, "check"));

const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const base = { id, current, checkedAt: now() };
/** Writes the status unless an update is running (it owns the status while it runs). */
function report(fields) {
  if (isLocked(home, id)) return;
  writeStatus(home, id, { ...base, ...fields });
}

const pulled = tryGit(cfg.versionsRepo, ["pull", "-q", "--ff-only"], { timeoutMs: PULL_TIMEOUT });
if (!pulled.ok && isNetworkError(pulled.err)) {
  report({ state: "offline", reason: pulled.err.split("\n")[0] });
  process.exit(0);
}
// Any other pull failure (the clone has its own commits, say): carry on with the fichas it has.
if (!pulled.ok) base.versionsError = pulled.err.split("\n")[0];

const ficha = readFicha(cfg.versionsRepo, id);
if (!ficha?.latest) {
  report({ state: "up-to-date" });
  process.exit(0);
}
const version = ficha.latest;
const changes = ficha.versions.find((v) => v.version === version)?.changes ?? [];
Object.assign(base, { version, changes });

if (!(ficha.platforms ?? []).includes(currentPlatform())) {
  report({ state: "unsupported" });
  process.exit(0);
}
if (compareVersions(version, current) <= 0) {
  report({ state: "up-to-date" });
  process.exit(0);
}

// Installed already (the running copy is just the old one), or failed before: keep it, never retry by itself.
const prev = readStatus(home, id);
if (prev?.version === version && (prev.state === "installed" || prev.state === "failed")) {
  report({ ...prev, checkedAt: now(), current, changes });
  process.exit(0);
}
if (isLocked(home, id)) process.exit(0);

const repo = cfg.apps?.[id]?.repo;
if (!repo || !fs.existsSync(path.join(repo, ".git"))) {
  report({ state: "blocked", reason: "no-repo" });
  process.exit(0);
}
// Not -q: the error text is what the notice shows when it isn't the network.
const fetched = tryGit(repo, ["fetch", "origin", "--tags"], { timeoutMs: FETCH_TIMEOUT });
if (!fetched.ok) {
  // Offline shows nothing; any other git error (a local tag clashing with the published one…) is shown.
  if (isNetworkError(fetched.err)) report({ state: "offline", reason: fetched.err.split("\n")[0] });
  else report({ state: "blocked", reason: "git-error", detail: fetched.err });
  process.exit(0);
}
const state = repoState(repo, `v${version}`);
if (!state.hasTag) {
  report({ state: "blocked", reason: "no-tag" });
  process.exit(0);
}
const blocked = blockReason(state);
if (blocked) {
  report({ state: "blocked", ...blocked });
  process.exit(0);
}

report({ state: "updating", startedAt: now() });
// From here the update's own lock guards the app: let other checks run.
releaseLock(home, "check");
const updater = path.join(path.dirname(fileURLToPath(import.meta.url)), "update.mjs");
if (process.platform === "win32") {
  // Not detached: that is DETACHED_PROCESS, and the build's children would get consoles of their own. Node puts
  // a non-detached child in a job that dies with this process, so this check waits for the update instead
  // (the app doesn't wait for the check, and closing the app doesn't end it).
  const child = spawn(process.execPath, [updater, id, "--version", version], { stdio: "ignore", windowsHide: true });
  await new Promise((resolve) => child.on("exit", resolve).on("error", resolve));
} else {
  // Its own session: closing the app (or its terminal) doesn't end the update.
  spawn(process.execPath, [updater, id, "--version", version], { detached: process.platform !== "win32", stdio: "ignore", windowsHide: true }).unref();
}

// Temporary git repos for tests: bare "origins" and clones that play the two computers.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { git } from "../lib/git.mjs";

export const tmp = (prefix = "av-") => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

const identity = (repo) => {
  git(repo, "config", "user.name", "Test");
  git(repo, "config", "user.email", "test@users.noreply.github.com");
  git(repo, "config", "core.autocrlf", "false");
};

/** An empty bare repo whose default branch is main. */
export function makeBare(root, name) {
  const dir = path.join(root, name);
  git(root, "init", "-q", "--bare", "-b", "main", dir);
  return dir;
}

/** A clone of `origin` at root/name with a test identity. */
export function cloneRepo(origin, root, name) {
  const dir = path.join(root, name);
  git(root, "clone", "-q", "-c", "core.autocrlf=false", origin, dir);
  identity(dir);
  // An empty origin leaves the clone on an unborn branch: make it main.
  git(dir, "symbolic-ref", "HEAD", "refs/heads/main");
  return dir;
}

/** Writes a file (creating folders) and commits it. Returns the new commit. */
export function commitFile(repo, file, content, message) {
  const p = path.join(repo, file);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
  git(repo, "add", "--", file);
  git(repo, "commit", "-q", "-m", message);
  return git(repo, "rev-parse", "HEAD");
}

// --- Two computers, an app and the versions repo ---

const binDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "bin");

/**
 * A fake app's release script: `--misma` "builds" the version in tauri.conf.json by writing built.txt and
 * appending to builds.txt (both untracked). FAIL_BUILD makes it fail; DIRTY_BUILD makes it touch a tracked
 * file; SLOW_BUILD makes it take two seconds.
 */
const FAKE_RELEASE = `import fs from "node:fs";
const v = JSON.parse(fs.readFileSync("src-tauri/tauri.conf.json", "utf8")).version;
console.log("compilando " + v);
if (fs.existsSync("FAIL_BUILD")) { console.error("error de compilación simulado"); process.exit(1); }
if (fs.existsSync("SLOW_BUILD")) { const end = Date.now() + 2000; while (Date.now() < end); }
if (fs.existsSync("DIRTY_BUILD")) fs.appendFileSync("a.txt", "\\nsucio");
fs.appendFileSync("builds.txt", v + "\\n");
fs.writeFileSync("built.txt", v);
`;

/** Sets the fake app's version in tauri.conf.json and package.json, commits "Versión X" and tags vX. */
export function bumpFake(repo, version) {
  fs.writeFileSync(path.join(repo, "src-tauri", "tauri.conf.json"), JSON.stringify({ productName: "Fake", version }, null, 2));
  fs.writeFileSync(path.join(repo, "package.json"), JSON.stringify({ name: "fake", version }, null, 2));
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", `Versión ${version}`);
  git(repo, "tag", "-a", `v${version}`, "-m", `Fake ${version}`);
}

/**
 * root/app.git (fake app at v1.0.0), root/versions.git, and two computers pcA / pcB:
 * { home, app, versions } with home/config.json pointing at their clones.
 */
export function makeWorld() {
  const root = tmp("av-world-");
  const appOrigin = makeBare(root, "app.git");
  const seed = cloneRepo(appOrigin, root, "seed");
  fs.mkdirSync(path.join(seed, "src-tauri"), { recursive: true });
  commitFile(seed, "scripts/release.mjs", FAKE_RELEASE, "inicio");
  commitFile(seed, "a.txt", "a", "Archivo a");
  bumpFake(seed, "1.0.0");
  git(seed, "push", "-q", "origin", "main", "refs/tags/v1.0.0");

  const versionsOrigin = makeBare(root, "versions.git");
  const vseed = cloneRepo(versionsOrigin, root, "vseed");
  commitFile(vseed, "apps/.keep", "", "inicio");
  git(vseed, "push", "-q", "origin", "main");

  const pc = (name) => {
    const dir = path.join(root, name);
    fs.mkdirSync(dir);
    const home = path.join(dir, "home");
    const app = cloneRepo(appOrigin, dir, "app");
    const versions = cloneRepo(versionsOrigin, dir, "versions");
    fs.mkdirSync(home);
    fs.writeFileSync(path.join(home, "config.json"), JSON.stringify({ versionsRepo: versions, apps: { fake: { repo: app } } }));
    return { home, app, versions };
  };
  return { root, appOrigin, versionsOrigin, seed, pcA: pc("pcA"), pcB: pc("pcB") };
}

/** Runs bin/<script> as a given computer: { code, out } (stdout + stderr). */
export function runBin(script, args, { home, cwd, env = {}, timeoutMs = 120000 } = {}) {
  const r = spawnSync(process.execPath, [path.join(binDir, script), ...args], {
    cwd,
    encoding: "utf8",
    windowsHide: true,
    timeout: timeoutMs,
    env: { ...process.env, APP_VERSIONS_HOME: home, ...env },
  });
  return { code: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

/** A file's content on a bare repo's main, or null. */
export function showOnOrigin(bare, file) {
  const r = spawnSync("git", ["--git-dir", bare, "show", `main:${file}`], { encoding: "utf8", windowsHide: true });
  return r.status === 0 ? r.stdout : null;
}

/** Waits until `check()` is truthy (polling every 200 ms) or throws after `ms`. */
export async function waitFor(check, ms = 20000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = check();
    if (v) return v;
    if (Date.now() > end) throw new Error("waitFor: timeout");
    await new Promise((r) => setTimeout(r, 200));
  }
}

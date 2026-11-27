import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { git } from "../lib/git.mjs";
import { needsDeps } from "../lib/repo-state.mjs";
import { readStatus } from "../lib/status.mjs";
import { bumpFake, commitFile, makeWorld, runBin, tmp, waitFor } from "./helpers.mjs";

const binDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "bin");

/** pcA published 1.0.1 and then pushed a commit that is not a version yet. */
function publishedWithExtra() {
  const w = makeWorld();
  commitFile(w.pcA.app, "a.txt", "a2", "Arreglo de a");
  bumpFake(w.pcA.app, "1.0.1");
  const r = runBin("publish.mjs", ["fake", "--version", "1.0.1", "--repo", w.pcA.app], { home: w.pcA.home });
  assert.equal(r.code, 0, r.out);
  commitFile(w.pcA.app, "c.txt", "c", "Sin versión todavía");
  git(w.pcA.app, "push", "-q", "origin", "main");
  return w;
}
const update = (pc) => runBin("update.mjs", ["fake", "--version", "1.0.1"], { home: pc.home });
const built = (pc) => {
  const f = path.join(pc.app, "built.txt");
  return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null;
};

test("moves to exactly the tag (not origin/main), builds it and reports installed", () => {
  const { pcB } = publishedWithExtra();
  const r = update(pcB);
  assert.equal(r.code, 0, r.out);
  assert.equal(git(pcB.app, "rev-parse", "HEAD"), git(pcB.app, "rev-parse", "v1.0.1^{commit}"));
  assert.equal(built(pcB), "1.0.1");
  const s = readStatus(pcB.home, "fake");
  assert.equal(s.state, "installed");
  assert.ok(fs.existsSync(s.log));
});

test("a failing build reports failed with its log", () => {
  const { pcB } = publishedWithExtra();
  fs.writeFileSync(path.join(pcB.app, "FAIL_BUILD"), "");
  update(pcB);
  const s = readStatus(pcB.home, "fake");
  assert.equal(s.state, "failed");
  assert.equal(s.reason, "build");
  assert.match(fs.readFileSync(s.log, "utf8"), /error de compilación simulado/);
});

test("a lock held by a live process: exits without building", () => {
  const { pcB } = publishedWithExtra();
  fs.mkdirSync(path.join(pcB.home, "locks"), { recursive: true });
  fs.writeFileSync(path.join(pcB.home, "locks", "fake.lock"), String(process.pid));
  assert.equal(update(pcB).code, 0);
  assert.equal(built(pcB), null);
});

test("two checks at the same time build once", async () => {
  const { pcB } = publishedWithExtra();
  fs.writeFileSync(path.join(pcB.app, "SLOW_BUILD"), "");
  const env = { ...process.env, APP_VERSIONS_HOME: pcB.home };
  const start = () =>
    new Promise((resolve) => spawn(process.execPath, [path.join(binDir, "check.mjs"), "fake", "--current", "1.0.0"], { env, windowsHide: true, stdio: "ignore" }).on("exit", resolve));
  await Promise.all([start(), start()]);
  await waitFor(() => readStatus(pcB.home, "fake")?.state === "installed", 30000);
  await new Promise((r) => setTimeout(r, 3000)); // a second update, if any, would have built by now
  const builds = fs.readFileSync(path.join(pcB.app, "builds.txt"), "utf8").trim().split("\n");
  assert.deepEqual(builds, ["1.0.1"]);
});

test("a build that leaves tracked files changed reports failed", () => {
  const { pcB } = publishedWithExtra();
  fs.writeFileSync(path.join(pcB.app, "DIRTY_BUILD"), "");
  update(pcB);
  const s = readStatus(pcB.home, "fake");
  assert.equal(s.state, "failed");
  assert.equal(s.reason, "dirty-after-build");
});

test("check on a clean computer ends installed", async () => {
  const { pcB } = publishedWithExtra();
  runBin("check.mjs", ["fake", "--current", "1.0.0"], { home: pcB.home });
  await waitFor(() => readStatus(pcB.home, "fake")?.state === "installed", 20000);
  assert.equal(built(pcB), "1.0.1");
});

test("needsDeps: only for repos with a package-lock that changed or no node_modules", () => {
  const root = tmp();
  git(root, "init", "-q", "-b", "main", "r");
  const repo = path.join(root, "r");
  git(repo, "config", "user.email", "t@users.noreply.github.com");
  git(repo, "config", "user.name", "T");
  const a = commitFile(repo, "x.txt", "x", "uno");
  const b = commitFile(repo, "y.txt", "y", "dos");
  assert.equal(needsDeps(repo, a, b), false, "no package-lock: never");
  const c = commitFile(repo, "package-lock.json", "{}", "lock");
  fs.mkdirSync(path.join(repo, "node_modules"));
  const d = commitFile(repo, "z.txt", "z", "tres");
  assert.equal(needsDeps(repo, c, d), false, "lock unchanged, node_modules present");
  const e = commitFile(repo, "package-lock.json", '{"v":2}', "lock 2");
  assert.equal(needsDeps(repo, d, e), true, "lock changed");
  fs.rmSync(path.join(repo, "node_modules"), { recursive: true });
  assert.equal(needsDeps(repo, d, d), true, "node_modules missing");
});

test("an update that stops early (blocked) still releases the lock", () => {
  const { pcB } = publishedWithExtra();
  fs.writeFileSync(path.join(pcB.app, "a.txt"), "a medio hacer");
  update(pcB);
  assert.equal(readStatus(pcB.home, "fake").state, "blocked");
  assert.equal(fs.existsSync(path.join(pcB.home, "locks", "fake.lock")), false);
});

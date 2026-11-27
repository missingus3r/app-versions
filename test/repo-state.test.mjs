import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { git } from "../lib/git.mjs";
import { blockReason, repoState } from "../lib/repo-state.mjs";
import { cloneRepo, commitFile, makeBare, tmp } from "./helpers.mjs";

/** origin with v1.0.1 published, and a fresh clone "pc" of it. */
function world() {
  const root = tmp();
  const origin = makeBare(root, "app.git");
  const seed = cloneRepo(origin, root, "seed");
  commitFile(seed, "a.txt", "1", "inicio");
  git(seed, "tag", "-a", "v1.0.1", "-m", "v1.0.1");
  git(seed, "push", "-q", "origin", "main", "refs/tags/v1.0.1");
  const pc = cloneRepo(origin, root, "pc");
  return { origin, seed, pc };
}
const pushFromSeed = (w, msg) => {
  commitFile(w.seed, `${msg}.txt`, msg, msg);
  git(w.seed, "push", "-q", "origin", "main");
};
const reason = (pc) => {
  git(pc, "fetch", "-q", "origin", "--tags");
  return blockReason(repoState(pc, "v1.0.1"));
};

test("clean and behind origin is not blocked", () => {
  const w = world();
  pushFromSeed(w, "later");
  git(w.pc, "fetch", "-q", "origin");
  const s = repoState(w.pc, "v1.0.1");
  assert.equal(s.behind, 1);
  assert.equal(blockReason(s), null);
});

test("a modified tracked file blocks as dirty", () => {
  const w = world();
  fs.writeFileSync(path.join(w.pc, "a.txt"), "changed");
  assert.equal(reason(w.pc).reason, "dirty");
});

test("an untracked file alone does not block", () => {
  const w = world();
  fs.writeFileSync(path.join(w.pc, "new.txt"), "x");
  assert.equal(reason(w.pc), null);
});

test("a local commit not pushed blocks as unpushed", () => {
  const w = world();
  commitFile(w.pc, "b.txt", "b", "local");
  assert.equal(reason(w.pc).reason, "unpushed");
});

test("another branch blocks with its name", () => {
  const w = world();
  git(w.pc, "checkout", "-q", "-b", "x");
  assert.deepEqual(reason(w.pc), { reason: "branch", branch: "x" });
});

test("local and origin with different commits block as diverged", () => {
  const w = world();
  commitFile(w.pc, "b.txt", "b", "local");
  pushFromSeed(w, "remote");
  assert.equal(reason(w.pc).reason, "diverged");
});

test("HEAD past the tag (origin/main pulled by hand) blocks as ahead-of-version", () => {
  const w = world();
  pushFromSeed(w, "unreleased");
  git(w.pc, "pull", "-q", "--ff-only");
  assert.equal(reason(w.pc).reason, "ahead-of-version");
});

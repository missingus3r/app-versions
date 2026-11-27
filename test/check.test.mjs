import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { git } from "../lib/git.mjs";
import { readStatus, writeStatus } from "../lib/status.mjs";
import { bumpFake, commitFile, makeWorld, runBin } from "./helpers.mjs";

/** A world where pcA published 1.0.1; pcB still runs 1.0.0. */
function published() {
  const w = makeWorld();
  commitFile(w.pcA.app, "a.txt", "a2", "Arreglo de a");
  bumpFake(w.pcA.app, "1.0.1");
  const r = runBin("publish.mjs", ["fake", "--version", "1.0.1", "--repo", w.pcA.app], { home: w.pcA.home });
  assert.equal(r.code, 0, r.out);
  return w;
}
const check = (pc, current, env) => runBin("check.mjs", ["fake", "--current", current], { home: pc.home, env });

test("no network for the versions repo: offline", () => {
  const { pcB } = published();
  git(pcB.versions, "remote", "set-url", "origin", path.join(pcB.home, "nowhere.git"));
  assert.equal(check(pcB, "1.0.0").code, 0);
  assert.equal(readStatus(pcB.home, "fake").state, "offline");
});

test("a platform the app does not list: unsupported", () => {
  const { pcA, pcB } = published();
  const file = path.join(pcA.versions, "apps", "fake.json");
  const f = JSON.parse(fs.readFileSync(file, "utf8"));
  f.platforms = ["windows"];
  fs.writeFileSync(file, JSON.stringify(f, null, 2));
  git(pcA.versions, "commit", "-q", "-am", "solo windows");
  git(pcA.versions, "push", "-q", "origin", "main");
  check(pcB, "1.0.0", { APP_VERSIONS_PLATFORM: "linux" });
  assert.equal(readStatus(pcB.home, "fake").state, "unsupported");
});

test("already on the latest: up-to-date", () => {
  const { pcB } = published();
  check(pcB, "1.0.1");
  assert.equal(readStatus(pcB.home, "fake").state, "up-to-date");
});

test("uncommitted changes: blocked, nothing built", () => {
  const { pcB } = published();
  fs.writeFileSync(path.join(pcB.app, "a.txt"), "a medio hacer");
  check(pcB, "1.0.0");
  const s = readStatus(pcB.home, "fake");
  assert.equal(s.state, "blocked");
  assert.equal(s.reason, "dirty");
  assert.equal(s.version, "1.0.1");
  assert.deepEqual(s.changes, [{ es: "Arreglo de a" }]);
  assert.equal(fs.existsSync(path.join(pcB.app, "built.txt")), false);
});

test("a failed attempt at the same version is not retried by itself", () => {
  const { pcB } = published();
  writeStatus(pcB.home, "fake", { id: "fake", state: "failed", current: "1.0.0", version: "1.0.1", log: "x.log" });
  check(pcB, "1.0.0");
  assert.equal(readStatus(pcB.home, "fake").state, "failed");
  assert.equal(fs.existsSync(path.join(pcB.app, "built.txt")), false);
});

test("an installed version stays installed while the old one is still running", () => {
  const { pcB } = published();
  writeStatus(pcB.home, "fake", { id: "fake", state: "installed", current: "1.0.0", version: "1.0.1" });
  check(pcB, "1.0.0");
  assert.equal(readStatus(pcB.home, "fake").state, "installed");
});

test("clean: starts the update", () => {
  const { pcB } = published();
  check(pcB, "1.0.0");
  const s = readStatus(pcB.home, "fake");
  assert.ok(["updating", "pulling", "deps", "building", "installed"].includes(s.state), s.state);
  assert.equal(s.version, "1.0.1");
});

test("a git error that is not the network is reported, not hidden as offline", () => {
  const { pcB } = published();
  // A local tag with the same name as the published one: `fetch --tags` refuses to clobber it.
  git(pcB.app, "tag", "-a", "v1.0.1", "-m", "local");
  check(pcB, "1.0.0");
  const s = readStatus(pcB.home, "fake");
  assert.equal(s.state, "blocked");
  assert.equal(s.reason, "git-error");
  assert.match(s.detail, /clobber|existing tag|rejected/i);
});

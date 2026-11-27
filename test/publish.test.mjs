import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { git } from "../lib/git.mjs";
import { bumpFake, commitFile, makeWorld, runBin, showOnOrigin } from "./helpers.mjs";

const preflight = (pc, version) => runBin("publish.mjs", ["fake", "--preflight", "--version", version, "--repo", pc.app], { home: pc.home });
const publish = (pc, version) => runBin("publish.mjs", ["fake", "--version", version, "--repo", pc.app], { home: pc.home });
const posix = (p) => p.replace(/\\/g, "/");

test("preflight: only from main", () => {
  const { pcA } = makeWorld();
  git(pcA.app, "checkout", "-q", "-b", "x");
  const r = preflight(pcA, "1.0.1");
  assert.equal(r.code, 1);
  assert.match(r.out, /main/);
});

test("preflight: stops when the other computer already pushed", () => {
  const { pcA, pcB } = makeWorld();
  commitFile(pcB.app, "b.txt", "b", "Desde B");
  git(pcB.app, "push", "-q", "origin", "main");
  const r = preflight(pcA, "1.0.1");
  assert.equal(r.code, 1);
  assert.match(r.out, /hacé pull/);
});

test("preflight: stops when the tag already exists on origin", () => {
  const { pcA, seed } = makeWorld();
  git(seed, "tag", "-a", "v1.0.1", "-m", "x");
  git(seed, "push", "-q", "origin", "refs/tags/v1.0.1");
  const r = preflight(pcA, "1.0.1");
  assert.equal(r.code, 1);
  assert.match(r.out, /v1\.0\.1/);
});

test("preflight: stops without the local config", () => {
  const { pcA, root } = makeWorld();
  const r = runBin("publish.mjs", ["fake", "--preflight", "--version", "1.0.1", "--repo", pcA.app], { home: path.join(root, "nohome") });
  assert.equal(r.code, 1);
  assert.match(r.out, /setup/);
});

test("preflight: passes when clean and up to date", () => {
  const { pcA } = makeWorld();
  const r = preflight(pcA, "1.0.1");
  assert.equal(r.code, 0, r.out);
});

test("publish: pushes main and the tag by name only, and writes the ficha", () => {
  const { root, pcA, versionsOrigin } = makeWorld();
  git(pcA.app, "tag", "privado/x");
  commitFile(pcA.app, "a.txt", "a2", "Arreglo de a");
  bumpFake(pcA.app, "1.0.1");
  const r = publish(pcA, "1.0.1");
  assert.equal(r.code, 0, r.out);
  const refs = git(pcA.app, "ls-remote", "origin");
  assert.match(refs, /refs\/tags\/v1\.0\.1/);
  assert.doesNotMatch(refs, /privado/);
  assert.equal(git(pcA.app, "rev-parse", "origin/main"), git(pcA.app, "rev-parse", "HEAD"));
  const text = showOnOrigin(versionsOrigin, "apps/fake.json");
  const ficha = JSON.parse(text);
  assert.equal(ficha.latest, "1.0.1");
  assert.equal(ficha.name, "Fake");
  assert.deepEqual(ficha.versions[0].changes, [{ es: "Arreglo de a" }]);
  assert.ok(!text.includes(posix(root)) && !text.includes(root.replace(/\\/g, "\\\\")), "no local paths in the ficha");
  assert.match(showOnOrigin(versionsOrigin, "README.md"), /\| Fake \| 1\.0\.1 \|/);
});

test("publish: a rejected push of the versions repo is rebased and retried", () => {
  const { pcA, pcB, versionsOrigin } = makeWorld();
  // B has another app's ficha ready; A's pre-push hook pushes it first, once, so A's push is rejected.
  commitFile(pcB.versions, "apps/otra.json", "{}\n", "Otra 1.0.0");
  const marker = posix(path.join(pcA.home, "raced"));
  const hook = path.join(pcA.versions, ".git", "hooks", "pre-push");
  fs.writeFileSync(hook, `#!/bin/sh\nif [ ! -f "${marker}" ]; then touch "${marker}"; git -C "${posix(pcB.versions)}" push -q origin main; fi\nexit 0\n`, { mode: 0o755 });
  bumpFake(pcA.app, "1.0.1");
  const r = publish(pcA, "1.0.1");
  assert.equal(r.code, 0, r.out);
  assert.ok(fs.existsSync(marker), "the race happened");
  assert.ok(showOnOrigin(versionsOrigin, "apps/otra.json"));
  assert.equal(JSON.parse(showOnOrigin(versionsOrigin, "apps/fake.json")).latest, "1.0.1");
});

test("publish: repeating it changes nothing", () => {
  const { pcA, versionsOrigin } = makeWorld();
  bumpFake(pcA.app, "1.0.1");
  assert.equal(publish(pcA, "1.0.1").code, 0);
  const before = showOnOrigin(versionsOrigin, "apps/fake.json");
  const again = publish(pcA, "1.0.1");
  assert.equal(again.code, 0, again.out);
  assert.equal(showOnOrigin(versionsOrigin, "apps/fake.json"), before);
});

test("seed: writes the current tagged version without pushing the app", () => {
  const { pcA, versionsOrigin } = makeWorld();
  const r = runBin("publish.mjs", ["fake", "--seed", "--repo", pcA.app], { home: pcA.home });
  assert.equal(r.code, 0, r.out);
  const ficha = JSON.parse(showOnOrigin(versionsOrigin, "apps/fake.json"));
  assert.equal(ficha.latest, "1.0.0");
  assert.equal(ficha.versions.length, 1);
});

test("publish: private annotated tags stay local even with push.followTags on", () => {
  const { pcA } = makeWorld();
  git(pcA.app, "config", "push.followTags", "true");
  git(pcA.app, "tag", "-a", "privado/y", "-m", "privado");
  bumpFake(pcA.app, "1.0.1");
  assert.equal(publish(pcA, "1.0.1").code, 0);
  assert.doesNotMatch(git(pcA.app, "ls-remote", "origin"), /privado/);
});

test("publish: work staged in the versions clone is not committed", () => {
  const { pcA, versionsOrigin } = makeWorld();
  fs.writeFileSync(path.join(pcA.versions, "wip.txt"), "a medio hacer");
  git(pcA.versions, "add", "wip.txt");
  bumpFake(pcA.app, "1.0.1");
  const r = publish(pcA, "1.0.1");
  assert.equal(r.code, 0, r.out);
  assert.equal(showOnOrigin(versionsOrigin, "wip.txt"), null);
  assert.ok(showOnOrigin(versionsOrigin, "apps/fake.json"));
});

test("publish and preflight stop when the versions clone is not on main", () => {
  const { pcA } = makeWorld();
  git(pcA.versions, "checkout", "-q", "-b", "x");
  const pre = preflight(pcA, "1.0.1");
  assert.equal(pre.code, 1);
  assert.match(pre.out, /repo de versiones.*main|main.*repo de versiones/s);
  bumpFake(pcA.app, "1.0.1");
  const r = publish(pcA, "1.0.1");
  assert.equal(r.code, 1);
  assert.match(r.out, /main/);
});

test("publish: the retry after a failed push really publishes", () => {
  const { pcA, versionsOrigin } = makeWorld();
  // The network is down for the whole first publish (its push and its own retry), then it's back.
  const count = posix(path.join(pcA.home, "push-count"));
  fs.writeFileSync(path.join(pcA.versions, ".git", "hooks", "pre-push"), `#!/bin/sh\necho x >> "${count}"\nif [ $(wc -l < "${count}") -le 2 ]; then exit 1; fi\nexit 0\n`, { mode: 0o755 });
  bumpFake(pcA.app, "1.0.1");
  assert.equal(publish(pcA, "1.0.1").code, 1, "first push fails");
  assert.equal(showOnOrigin(versionsOrigin, "apps/fake.json"), null);
  const again = publish(pcA, "1.0.1");
  assert.equal(again.code, 0, again.out);
  assert.equal(JSON.parse(showOnOrigin(versionsOrigin, "apps/fake.json")).latest, "1.0.1");
});

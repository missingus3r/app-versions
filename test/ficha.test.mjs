import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { git } from "../lib/git.mjs";
import { addVersion, changesBetween, defaultsFromRepo, newEntry, readFicha, writeFicha } from "../lib/ficha.mjs";
import { cloneRepo, commitFile, makeBare, tmp } from "./helpers.mjs";

/** v1.0.0 → "Arreglo A" → a merge → "Versión 1.0.1" → v1.0.1. */
function appRepo({ translations = true } = {}) {
  const root = tmp();
  const origin = makeBare(root, "App.git");
  const repo = cloneRepo(origin, root, "app");
  commitFile(repo, "src-tauri/tauri.conf.json", JSON.stringify({ productName: "Fake", version: "1.0.0" }), "inicio");
  git(repo, "tag", "-a", "v1.0.0", "-m", "v1.0.0");
  commitFile(repo, "a.txt", "a", "Arreglo A");
  git(repo, "checkout", "-q", "-b", "rama");
  commitFile(repo, "b.txt", "b", "Cosa en una rama");
  git(repo, "checkout", "-q", "main");
  git(repo, "merge", "-q", "--no-ff", "rama", "-m", "Merge branch 'rama'");
  if (translations) {
    commitFile(repo, "src/i18n/changelog/en.json", JSON.stringify({ "Arreglo A": "Fix A" }), "Traducciones");
  }
  commitFile(repo, "src-tauri/tauri.conf.json", JSON.stringify({ productName: "Fake", version: "1.0.1" }), "Versión 1.0.1");
  git(repo, "tag", "-a", "v1.0.1", "-m", "v1.0.1");
  git(repo, "remote", "set-url", "origin", "https://github.com/u/App.git");
  return repo;
}

test("changes skip version bumps and merges, and carry translations when present", () => {
  const repo = appRepo();
  const changes = changesBetween(repo, "v1.0.0", "v1.0.1");
  assert.deepEqual(changes[0], { es: "Arreglo A", en: "Fix A" });
  assert.deepEqual(
    changes.map((c) => c.es),
    ["Arreglo A", "Cosa en una rama", "Traducciones"],
  );
});

test("without translation files only es is given", () => {
  const repo = appRepo({ translations: false });
  assert.deepEqual(changesBetween(repo, "v1.0.0", "v1.0.1")[0], { es: "Arreglo A" });
});

test("defaults come from the repo and never carry a local path", () => {
  const repo = appRepo();
  const d = defaultsFromRepo(repo);
  assert.deepEqual(d, {
    name: "Fake",
    repo: "https://github.com/u/App",
    platforms: ["windows", "linux"],
    rebuild: ["node", "scripts/release.mjs", "--misma"],
  });
  assert.ok(!JSON.stringify(d).includes(repo.slice(0, 10)));
});

test("an origin that is a local folder never reaches the ficha", () => {
  const repo = appRepo();
  git(repo, "remote", "set-url", "origin", "C:/Users/someone/repos/App.git");
  assert.equal(defaultsFromRepo(repo).repo, null);
});

test("newEntry describes the tag", () => {
  const repo = appRepo();
  const e = newEntry({ repo, version: "1.0.1", prevTag: "v1.0.0", platform: "windows", now: new Date("2026-11-27T15:04:05Z") });
  assert.equal(e.tag, "v1.0.1");
  assert.equal(e.commit, git(repo, "rev-parse", "v1.0.1^{commit}"));
  assert.equal(e.date, "2026-11-27T15:04:05Z");
  assert.equal(e.publishedFrom, "windows");
  assert.equal(e.changes.length, 3);
});

test("addVersion keeps the newest first, latest is the highest, and repeats are ignored", () => {
  let f = { id: "fake", name: "Fake", versions: [] };
  f = addVersion(f, { version: "1.0.0", changes: [] });
  f = addVersion(f, { version: "1.0.1", changes: [] });
  assert.equal(f.latest, "1.0.1");
  assert.equal(f.versions[0].version, "1.0.1");
  const again = addVersion(f, { version: "1.0.1", changes: [{ es: "otro" }] });
  assert.equal(again.versions.length, 2);
  assert.deepEqual(again, f);
});

test("ficha files round-trip with a trailing newline", () => {
  const dir = tmp();
  writeFicha(dir, { id: "fake", name: "Fake", latest: "1.0.0", versions: [] });
  const text = fs.readFileSync(path.join(dir, "apps", "fake.json"), "utf8");
  assert.ok(text.endsWith("}\n"));
  assert.equal(readFicha(dir, "fake").name, "Fake");
  assert.equal(readFicha(dir, "nope"), null);
});

test("translations stored as { subject, body } objects give the subject", () => {
  const root = tmp();
  const origin = makeBare(root, "App.git");
  const repo = cloneRepo(origin, root, "app");
  commitFile(repo, "x.txt", "x", "inicio");
  git(repo, "tag", "-a", "v1.0.0", "-m", "v1.0.0");
  commitFile(repo, "a.txt", "a", "Arreglo A");
  commitFile(repo, "src/i18n/changelog/en.json", JSON.stringify({ "Arreglo A": { subject: "Fix A", body: "- details" } }), "Traducciones");
  commitFile(repo, "src/i18n/changelog/pt.json", JSON.stringify({ "Arreglo A": { subject: "Correção A" } }), "Más traducciones");
  git(repo, "tag", "-a", "v1.0.1", "-m", "v1.0.1");
  assert.deepEqual(changesBetween(repo, "v1.0.0", "v1.0.1")[0], { es: "Arreglo A", en: "Fix A", pt: "Correção A" });
});

test("credentials in an https origin never reach the ficha", () => {
  const repo = appRepo();
  git(repo, "remote", "set-url", "origin", "https://user:ghp_secret@github.com/u/App.git");
  assert.equal(defaultsFromRepo(repo).repo, "https://github.com/u/App");
});

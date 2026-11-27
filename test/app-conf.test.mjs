import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { git } from "../lib/git.mjs";
import { appConf } from "../lib/app-conf.mjs";
import { defaultsFromRepo } from "../lib/ficha.mjs";
import { cloneRepo, commitFile, makeBare, tmp } from "./helpers.mjs";

/** An app repo with the given files (path → JSON object) and a GitHub-like origin. */
function repoWith(files) {
  const root = tmp();
  const repo = cloneRepo(makeBare(root, "App.git"), root, "app");
  for (const [file, json] of Object.entries(files)) commitFile(repo, file, JSON.stringify(json), `agrega ${file}`);
  git(repo, "remote", "set-url", "origin", "https://github.com/u/App.git");
  return repo;
}

test("a Tauri app is read from tauri.conf.json, even when it also has a package.json", () => {
  const repo = repoWith({
    "package.json": { name: "app-js", version: "9.9.9" },
    "src-tauri/tauri.conf.json": { productName: "Tauri App", version: "1.2.3" },
  });
  assert.deepEqual(appConf(repo), { name: "Tauri App", version: "1.2.3", platforms: ["windows", "linux"], file: "src-tauri/tauri.conf.json" });
});

test("an app without Tauri (Electron) is read from package.json", () => {
  const repo = repoWith({ "package.json": { name: "alpha-app", productName: "Alpha App", version: "0.2.0" } });
  assert.deepEqual(appConf(repo), { name: "Alpha App", version: "0.2.0", platforms: ["windows", "linux"], file: "package.json" });
});

test("package.json may narrow the platforms; without productName the name is used", () => {
  const repo = repoWith({ "package.json": { name: "solo-windows", version: "1.0.0", appVersions: { platforms: ["windows"] } } });
  const conf = appConf(repo);
  assert.equal(conf.name, "solo-windows");
  assert.deepEqual(conf.platforms, ["windows"]);
});

test("a new ficha for an Electron app takes its name and platforms from package.json", () => {
  const repo = repoWith({ "package.json": { name: "x", productName: "Electron App", version: "0.2.0", appVersions: { platforms: ["windows"] } } });
  assert.deepEqual(defaultsFromRepo(repo), {
    name: "Electron App",
    repo: "https://github.com/u/App",
    platforms: ["windows"],
    rebuild: ["node", "scripts/release.mjs", "--misma"],
  });
});

test("the files the version is read from are the app's, not the folder the command runs in", () => {
  const repo = repoWith({ "package.json": { name: "x", version: "3.0.0" } });
  assert.ok(!fs.existsSync(path.join(repo, "src-tauri")));
  assert.equal(appConf(repo).version, "3.0.0");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { currentPlatform, homeDir, readConfig, registerApp, writeConfig } from "../lib/home.mjs";

test("APP_VERSIONS_HOME wins", () => {
  assert.equal(homeDir({ APP_VERSIONS_HOME: "/x" }, "linux"), "/x");
});

test("Windows uses LOCALAPPDATA", () => {
  assert.equal(homeDir({ LOCALAPPDATA: "C:\L" }, "win32"), path.win32.join("C:\L", "app-versions"));
});

test("Linux ignores a relative XDG_DATA_HOME", () => {
  assert.equal(homeDir({ HOME: "/h", XDG_DATA_HOME: "rel" }, "linux"), "/h/.local/share/app-versions");
  assert.equal(homeDir({ HOME: "/h", XDG_DATA_HOME: "/d" }, "linux"), "/d/app-versions");
});

test("platform names and the test override", () => {
  assert.equal(currentPlatform({ APP_VERSIONS_PLATFORM: "linux" }), "linux");
  assert.equal(currentPlatform({}), process.platform === "win32" ? "windows" : "linux");
});

test("config: missing file, write, and registering an app twice keeps one entry", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "av-home-"));
  assert.deepEqual(readConfig(home), { apps: {} });
  writeConfig(home, { versionsRepo: "/v", apps: {} });
  registerApp(home, "fake", "/code/fake");
  registerApp(home, "fake", "/code/fake");
  const cfg = readConfig(home);
  assert.equal(cfg.versionsRepo, "/v");
  assert.deepEqual(cfg.apps, { fake: { repo: "/code/fake" } });
});

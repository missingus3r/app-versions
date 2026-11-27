// An app's name, version and platforms, read from its own files.
//
// Tauri apps: src-tauri/tauri.conf.json (productName, version). Apps without it (Electron and other Node apps):
// package.json (productName or name, version). Platforms default to both; a package.json app may narrow them with
// "appVersions": { "platforms": ["windows"] }.
import fs from "node:fs";
import path from "node:path";

const DEFAULT_PLATFORMS = ["windows", "linux"];
const TAURI = path.join("src-tauri", "tauri.conf.json");

/** { name, version, platforms, file } of the app at `repo` (`file` is the one the version was read from). */
export function appConf(repo) {
  const tauri = path.join(repo, TAURI);
  if (fs.existsSync(tauri)) {
    const conf = JSON.parse(fs.readFileSync(tauri, "utf8"));
    return { name: conf.productName, version: conf.version, platforms: DEFAULT_PLATFORMS, file: TAURI.replace(/\\/g, "/") };
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(repo, "package.json"), "utf8"));
  const platforms = Array.isArray(pkg.appVersions?.platforms) && pkg.appVersions.platforms.length ? pkg.appVersions.platforms : DEFAULT_PLATFORMS;
  return { name: pkg.productName ?? pkg.name, version: pkg.version, platforms, file: "package.json" };
}

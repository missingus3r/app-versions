// The per-computer folder (never in the repo): config.json, status/, logs/, locks/.
//   Windows: %LOCALAPPDATA%\app-versions
//   Linux:   $XDG_DATA_HOME/app-versions (only if absolute), else ~/.local/share/app-versions
//   APP_VERSIONS_HOME overrides both (tests use it to simulate a second computer).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function homeDir(env = process.env, platform = process.platform) {
  if (env.APP_VERSIONS_HOME) return env.APP_VERSIONS_HOME;
  if (platform === "win32") {
    const base = env.LOCALAPPDATA ?? path.win32.join(env.USERPROFILE ?? os.homedir(), "AppData", "Local");
    return path.win32.join(base, "app-versions");
  }
  const xdg = env.XDG_DATA_HOME;
  const base = xdg && path.posix.isAbsolute(xdg) ? xdg : path.posix.join(env.HOME ?? os.homedir(), ".local", "share");
  return path.posix.join(base, "app-versions");
}

/** "windows" or "linux"; APP_VERSIONS_PLATFORM overrides it (tests only). */
export function currentPlatform(env = process.env) {
  if (env.APP_VERSIONS_PLATFORM) return env.APP_VERSIONS_PLATFORM;
  return process.platform === "win32" ? "windows" : "linux";
}

const configFile = (home) => path.join(home, "config.json");

/** The config, or an empty one when the file is missing or unreadable. */
export function readConfig(home) {
  try {
    const cfg = JSON.parse(fs.readFileSync(configFile(home), "utf8"));
    return { ...cfg, apps: cfg.apps ?? {} };
  } catch {
    return { apps: {} };
  }
}

export function writeConfig(home, cfg) {
  fs.mkdirSync(home, { recursive: true });
  const file = configFile(home);
  fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(cfg, null, 2)}\n`);
  fs.renameSync(`${file}.tmp`, file);
}

/** Records where this computer keeps an app's code (each install calls it; repeating is harmless). */
export function registerApp(home, id, repoPath) {
  const cfg = readConfig(home);
  if (cfg.apps[id]?.repo === repoPath) return;
  cfg.apps[id] = { repo: repoPath };
  writeConfig(home, cfg);
}

// Child processes. Every call hides its window on Windows (windowsHide), so nothing flashes on screen.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";

/** Runs git and returns its trimmed stdout; throws with git's stderr. */
export function git(cwd, ...args) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${(r.stderr || r.stdout).trim()}`);
  return r.stdout.trim();
}

/** Like git() but never throws: { ok, out, err }. timeoutMs kills it (a hung network fetch). */
export function tryGit(cwd, args, { timeoutMs } = {}) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true, timeout: timeoutMs });
  const ok = !r.error && r.status === 0;
  return { ok, out: (r.stdout ?? "").trim(), err: r.error ? String(r.error.message) : (r.stderr ?? "").trim() };
}

/**
 * Runs a command with its output appended to the file `log` (or ignored) and returns the exit code.
 * `shell` is for Windows .cmd files (npm), which Node 22 refuses to start without a shell.
 */
export function run(cmd, args, { cwd, env, log, timeoutMs, shell = false } = {}) {
  const fd = log ? fs.openSync(log, "a") : "ignore";
  try {
    const r = spawnSync(cmd, args, { cwd, env, stdio: ["ignore", fd, fd], timeout: timeoutMs, shell, windowsHide: true });
    if (r.error) {
      if (log) fs.appendFileSync(log, `\n${r.error.message}\n`);
      return 1;
    }
    return r.status ?? 1;
  } finally {
    if (typeof fd === "number") fs.closeSync(fd);
  }
}

/** The repo's effective user.email ("" if none). */
export function userEmail(cwd) {
  try {
    return execFileSync("git", ["config", "user.email"], { cwd, encoding: "utf8", windowsHide: true }).trim();
  } catch {
    return "";
  }
}

/**
 * Whether a git failure means "can't reach the remote" (offline: nothing to show) rather than a problem with
 * the repo itself (a clashing tag, history that can't fast-forward…), which the user has to see.
 */
export function isNetworkError(text) {
  return /could not resolve host|unable to access|connection (timed out|refused|reset)|timed out|could not read from remote|does not appear to be a git repository|network is unreachable|ETIMEDOUT|ECONNRESET|ENOTFOUND|SSL|early EOF|the remote end hung up/i.test(
    String(text),
  );
}

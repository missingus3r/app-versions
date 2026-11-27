// Locks in the local folder's locks/: <id>.lock while an app updates, check.lock while a check runs.
// The file holds { pid, startedAt }. A lock is stale (and gets replaced) when its process is gone or when it is
// older than any update can take: after a reboot the same PID may belong to another process.
import fs from "node:fs";
import path from "node:path";

/** No update (fetch + npm ci + an LTO release build on 2 cores) takes this long. */
const MAX_AGE_MS = 2 * 60 * 60 * 1000;

const lockFile = (home, name) => path.join(home, "locks", `${name}.lock`);

function alive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // EPERM: it exists but belongs to someone else (still alive).
    return e.code === "EPERM";
  }
}

/** { pid, startedAt } of a lock file (also the old plain-PID format), or null. */
function readLock(file) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8").trim();
  } catch {
    return null;
  }
  try {
    const v = JSON.parse(text);
    if (typeof v === "number") return { pid: v, startedAt: null };
    return { pid: Number(v.pid), startedAt: v.startedAt ?? null };
  } catch {
    return { pid: Number(text), startedAt: null };
  }
}

function held(lock) {
  if (!lock || !alive(lock.pid)) return false;
  const started = lock.startedAt ? Date.parse(lock.startedAt) : NaN;
  return Number.isNaN(started) || Date.now() - started < MAX_AGE_MS;
}

/** True when this process now holds the lock. */
export function acquireLock(home, name) {
  const file = lockFile(home, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(file, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }), { flag: "wx" });
      return true;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      if (held(readLock(file))) return false;
      fs.rmSync(file, { force: true });
    }
  }
  return false;
}

/** Waits (polling) until the lock can be taken; false after timeoutMs. */
export async function waitForLock(home, name, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (!acquireLock(home, name)) {
    if (Date.now() > end) return false;
    await new Promise((r) => setTimeout(r, 250));
  }
  return true;
}

/** True while a live, recent process holds the lock (does not take it). */
export function isLocked(home, name) {
  return held(readLock(lockFile(home, name)));
}

export function releaseLock(home, name) {
  fs.rmSync(lockFile(home, name), { force: true });
}

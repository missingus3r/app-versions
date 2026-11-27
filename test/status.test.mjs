import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { acquireLock, isLocked, releaseLock } from "../lib/lock.mjs";
import { readStatus, writeStatus } from "../lib/status.mjs";
import { tmp } from "./helpers.mjs";

test("status round-trips", () => {
  const home = tmp();
  const s = { id: "fake", state: "building", current: "1.0.0", version: "1.0.1", checkedAt: "2026-11-27T00:00:00Z" };
  writeStatus(home, "fake", s);
  assert.deepEqual(readStatus(home, "fake"), s);
});

test("a half-written status reads as null", () => {
  const home = tmp();
  fs.mkdirSync(path.join(home, "status"), { recursive: true });
  fs.writeFileSync(path.join(home, "status", "fake.json"), '{"id":');
  assert.equal(readStatus(home, "fake"), null);
  assert.equal(readStatus(home, "missing"), null);
});

test("a lock held by a live process is refused; a dead one is replaced", () => {
  const home = tmp();
  assert.equal(acquireLock(home, "fake"), true);
  assert.equal(acquireLock(home, "fake"), false, "this very process holds it");
  releaseLock(home, "fake");
  fs.writeFileSync(path.join(home, "locks", "fake.lock"), "999999");
  assert.equal(acquireLock(home, "fake"), true, "pid 999999 is not running");
  releaseLock(home, "fake");
  assert.equal(fs.existsSync(path.join(home, "locks", "fake.lock")), false);
});

test("a lock older than the longest update is stale even if its PID is alive again (reused after a reboot)", () => {
  const home = tmp();
  fs.mkdirSync(path.join(home, "locks"), { recursive: true });
  const lock = path.join(home, "locks", "fake.lock");
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
  assert.equal(isLocked(home, "fake"), true, "a fresh lock of a live process holds");
  const old = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, startedAt: old }));
  assert.equal(isLocked(home, "fake"), false);
  assert.equal(acquireLock(home, "fake"), true);
  releaseLock(home, "fake");
});

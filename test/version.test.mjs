import { test } from "node:test";
import assert from "node:assert/strict";
import { compareVersions } from "../lib/version.mjs";

test("compares each number as a number", () => {
  assert.equal(compareVersions("0.8.10", "0.8.9"), 1);
  assert.equal(compareVersions("1.0.0", "1.0.0"), 0);
  assert.equal(compareVersions("0.2.0", "0.10.0"), -1);
});

test("rejects anything that is not X.Y.Z", () => {
  assert.throws(() => compareVersions("0.8", "0.8.0"));
  assert.throws(() => compareVersions("0.8.0-beta", "0.8.0"));
});

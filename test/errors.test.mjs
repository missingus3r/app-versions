import { test } from "node:test";
import assert from "node:assert/strict";
import { isNetworkError } from "../lib/git.mjs";

test("network failures are told apart from other git errors", () => {
  assert.equal(isNetworkError("fatal: unable to access 'https://github.com/u/a.git/': Could not resolve host: github.com"), true);
  assert.equal(isNetworkError("ssh: connect to host github.com port 22: Connection timed out"), true);
  assert.equal(isNetworkError("fatal: Could not read from remote repository."), true);
  assert.equal(isNetworkError("spawnSync git ETIMEDOUT"), true);
  assert.equal(isNetworkError("fatal: 'C:/x/nowhere.git' does not appear to be a git repository"), true);
  assert.equal(isNetworkError(" ! [rejected]        v1.0.1     -> v1.0.1  (would clobber existing tag)"), false);
  assert.equal(isNetworkError("fatal: Not possible to fast-forward, aborting."), false);
});

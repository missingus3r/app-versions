// How an app's local clone stands against origin and the version tag: may the updater touch it?
// Callers fetch first (`git fetch origin --tags`); nothing here touches the network.
import fs from "node:fs";
import path from "node:path";
import { git, tryGit } from "./git.mjs";

/** { branch, dirty, ahead, behind, hasTag, pastTag } of `repo`, measured against origin/main and `tag`. */
export function repoState(repo, tag) {
  const branch = git(repo, "rev-parse", "--abbrev-ref", "HEAD");
  const dirty = git(repo, "status", "--porcelain", "--untracked-files=no") !== "";
  let ahead = 0;
  let behind = 0;
  const counts = tryGit(repo, ["rev-list", "--left-right", "--count", "HEAD...origin/main"]);
  if (counts.ok) [ahead, behind] = counts.out.split(/\s+/).map(Number);
  const hasTag = tryGit(repo, ["rev-parse", "-q", "--verify", `refs/tags/${tag}`]).ok;
  const pastTag = hasTag && Number(git(repo, "rev-list", "--count", `${tag}..HEAD`)) > 0;
  return { branch, dirty, ahead, behind, hasTag, pastTag };
}

/** null when the updater may move the repo to the tag; otherwise why not (first match wins). */
export function blockReason(s) {
  if (s.branch !== "main") return { reason: "branch", branch: s.branch };
  if (s.dirty) return { reason: "dirty" };
  if (s.ahead > 0 && s.behind > 0) return { reason: "diverged" };
  if (s.ahead > 0) return { reason: "unpushed" };
  if (s.pastTag) return { reason: "ahead-of-version" };
  return null;
}

/**
 * Does the update need `npm ci`? Only repos with a package-lock.json, when it changed between the two
 * commits or node_modules is missing.
 */
export function needsDeps(repo, oldHead, newHead) {
  if (!fs.existsSync(path.join(repo, "package-lock.json"))) return false;
  if (!fs.existsSync(path.join(repo, "node_modules"))) return true;
  return git(repo, "diff", "--name-only", oldHead, newHead, "--", "package-lock.json") !== "";
}

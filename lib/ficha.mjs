// The per-app file in apps/<id>.json: what the latest version is and what each version changed.
import fs from "node:fs";
import path from "node:path";
import { git, tryGit } from "./git.mjs";
import { compareVersions } from "./version.mjs";

const fichaFile = (versionsRepo, id) => path.join(versionsRepo, "apps", `${id}.json`);

export function readFicha(versionsRepo, id) {
  try {
    return JSON.parse(fs.readFileSync(fichaFile(versionsRepo, id), "utf8"));
  } catch {
    return null;
  }
}

export function writeFicha(versionsRepo, ficha) {
  const file = fichaFile(versionsRepo, ficha.id);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(ficha, null, 2)}\n`);
}

/**
 * "git@github.com:u/App.git" or "https://github.com/u/App.git" → "https://github.com/u/App".
 * Anything else (a local folder used as origin) → null: the ficha is public and never carries a path.
 */
function publicUrl(remote) {
  const ssh = /^git@([^:]+):(.+)$/.exec(remote);
  const url = ssh ? `https://${ssh[1]}/${ssh[2]}` : remote;
  if (!/^https?:\/\//.test(url)) return null;
  // https://user:token@host/... → https://host/... (a token in the remote must never go public).
  return url.replace(/^(https?:\/\/)[^/@]+@/, "$1").replace(/\.git$/, "");
}

/** Fields for a new ficha, from the app's repo. Nothing local (paths, machine names) goes in. */
export function defaultsFromRepo(repo) {
  const conf = JSON.parse(fs.readFileSync(path.join(repo, "src-tauri", "tauri.conf.json"), "utf8"));
  return {
    name: conf.productName,
    repo: publicUrl(git(repo, "remote", "get-url", "origin")),
    platforms: ["windows", "linux"],
    rebuild: ["node", "scripts/release.mjs", "--misma"],
  };
}

/** A JSON file as it is at `rev`, or {} if it isn't there. */
function jsonAt(repo, rev, file) {
  const r = tryGit(repo, ["show", `${rev}:${file}`]);
  if (!r.ok) return {};
  try {
    return JSON.parse(r.out);
  } catch {
    return {};
  }
}

/**
 * One change per commit between two tags, oldest first: no merges and no "Versión X" bumps.
 * en/pt come from the app's src/i18n/changelog/<lang>.json at `toTag` (the key is the Spanish subject).
 */
export function changesBetween(repo, fromTag, toTag) {
  const range = fromTag ? `${fromTag}..${toTag}` : toTag;
  const out = git(repo, "log", "--no-merges", "--topo-order", "--reverse", "--format=%s", range);
  const en = jsonAt(repo, toTag, "src/i18n/changelog/en.json");
  const pt = jsonAt(repo, toTag, "src/i18n/changelog/pt.json");
  // A translation is either the text or { subject, body } (AlphaTerm's format): only the subject is used.
  const text = (t) => (typeof t === "string" ? t : t?.subject);
  return out
    .split("\n")
    .filter((s) => s && !/^Versión \d+\.\d+\.\d+$/.test(s))
    .map((es) => ({ es, ...(text(en[es]) ? { en: text(en[es]) } : {}), ...(text(pt[es]) ? { pt: text(pt[es]) } : {}) }));
}

/** The entry for version `version` (tag v<version>). */
export function newEntry({ repo, version, prevTag, platform, now = new Date() }) {
  const tag = `v${version}`;
  return {
    version,
    tag,
    commit: git(repo, "rev-parse", `${tag}^{commit}`),
    date: now.toISOString().replace(/\.\d{3}Z$/, "Z"),
    publishedFrom: platform,
    changes: changesBetween(repo, prevTag, tag),
  };
}

/** Adds an entry (newest first, latest = the highest). A version already there leaves the ficha as it was. */
export function addVersion(ficha, entry) {
  if (ficha.versions?.some((v) => v.version === entry.version)) return ficha;
  const versions = [...(ficha.versions ?? []), entry].sort((a, b) => compareVersions(b.version, a.version));
  return { ...ficha, latest: versions[0].version, versions };
}

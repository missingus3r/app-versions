#!/usr/bin/env node
// Publishes an app's version: called by the app's release.mjs (the user never needs to run it by hand,
// except to retry a publish that failed after building).
//
//   publish.mjs <id> --preflight --version X [--repo <path>]   before bumping: may version X be made here?
//   publish.mjs <id> --version X [--repo <path>]               after building: push main + tag vX, write the ficha
//   publish.mjs <id> --seed [--repo <path>]                    first time: the ficha for the current tagged version
//
// --repo defaults to the current folder. Exit 0 = done, 1 = stopped (the reason is printed in Spanish).
// Never pushes more than `main` and the one tag, by name (repos keep private local tags).
import fs from "node:fs";
import path from "node:path";
import { appConf } from "../lib/app-conf.mjs";
import { git, tryGit } from "../lib/git.mjs";
import { addVersion, defaultsFromRepo, newEntry, readFicha, writeFicha } from "../lib/ficha.mjs";
import { currentPlatform, homeDir, readConfig } from "../lib/home.mjs";
import { renderReadme } from "../lib/readme.mjs";
import { repoState } from "../lib/repo-state.mjs";

const NET_TIMEOUT = 60000;

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const value = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const id = argv[0];
const repo = path.resolve(value("--repo") ?? process.cwd());

function stop(message) {
  console.error(message);
  process.exit(1);
}

if (!id || id.startsWith("--")) stop("Uso: publish.mjs <app> --preflight --version X | --version X | --seed [--repo <ruta>]");

const cfg = readConfig(homeDir());
const versionsRepo = cfg.versionsRepo;
if (!versionsRepo || !fs.existsSync(path.join(versionsRepo, ".git"))) {
  stop("Falta el repo de versiones en esta PC: clonarlo y correr `node bin/setup.mjs` en él.");
}

/** Publishing writes to the versions clone's main: on another branch the commit would land in the wrong place. */
function requireVersionsOnMain() {
  const branch = git(versionsRepo, "rev-parse", "--abbrev-ref", "HEAD");
  if (branch !== "main") stop(`El repo de versiones (${versionsRepo}) está en la rama ${branch}: tiene que estar en main para publicar.`);
}

/** Brings the versions clone up to date. A ficha commit left unpushed by a failed publish is rebased on top. */
function syncVersions() {
  const r = tryGit(versionsRepo, ["pull", "-q", "--rebase", "--autostash"], { timeoutMs: NET_TIMEOUT });
  if (!r.ok) stop(`No se pudo poner al día el repo de versiones (${versionsRepo}):\n${r.err}`);
}

/**
 * Pushes the versions clone's pending commits (this publish's, or one a failed publish left behind).
 * Only fichas and the README may go: other unpushed commits in that clone are the author's work, not ours.
 */
function pushVersions(label) {
  const ahead = Number(git(versionsRepo, "rev-list", "--count", "origin/main..HEAD"));
  if (ahead === 0) {
    console.log(`Repo de versiones: ${label} ya estaba publicada.`);
    return;
  }
  const files = git(versionsRepo, "diff", "--name-only", "origin/main..HEAD").split("\n").filter(Boolean);
  const foreign = files.filter((f) => !/^apps\/[^/]+\.json$/.test(f) && f !== "README.md");
  if (foreign.length) {
    stop(`El repo de versiones tiene commits sin subir que no son fichas (${foreign.join(", ")}): subilos o sacalos antes de publicar.`);
  }
  let pushed = tryGit(versionsRepo, ["push", "-q", "--no-follow-tags", "origin", "main"], { timeoutMs: NET_TIMEOUT });
  if (!pushed.ok) {
    // Someone else published another app meanwhile: each app has its own file, so a rebase never conflicts.
    syncVersions();
    pushed = tryGit(versionsRepo, ["push", "-q", "--no-follow-tags", "origin", "main"], { timeoutMs: NET_TIMEOUT });
  }
  if (!pushed.ok) stop(`No se pudo subir la ficha al repo de versiones (se puede reintentar con el mismo comando):\n${pushed.err}`);
  console.log(`Repo de versiones: ${label} publicada.`);
}

/** Version in the app's tauri.conf.json (or package.json for apps without Tauri). */
const confVersion = () => appConf(repo).version;

function preflight(version) {
  const tag = `v${version}`;
  const branch = git(repo, "rev-parse", "--abbrev-ref", "HEAD");
  if (branch !== "main") stop(`Las versiones se sacan desde main, y este repo está en la rama ${branch}.`);
  const fetched = tryGit(repo, ["fetch", "-q", "origin", "--tags"], { timeoutMs: NET_TIMEOUT });
  if (!fetched.ok) stop(`No se pudo traer lo último de GitHub, así que no se sabe si la otra PC ya publicó:\n${fetched.err}`);
  const s = repoState(repo, tag);
  if (s.behind > 0 && s.ahead > 0) stop("Este main y el de GitHub se separaron (cada uno tiene commits que el otro no). Unilos antes de sacar la versión.");
  if (s.behind > 0) stop("La otra PC publicó cambios que esta no tiene: hacé pull primero (git pull --ff-only).");
  requireVersionsOnMain();
  syncVersions();
  if (s.hasTag) stop(`Ya existe el tag ${tag} en esta PC.`);
  const remote = tryGit(repo, ["ls-remote", "--tags", "origin", `refs/tags/${tag}`], { timeoutMs: NET_TIMEOUT });
  if (!remote.ok) stop(`No se pudo consultar GitHub:\n${remote.err}`);
  if (remote.out) stop(`Ya existe ${tag} en GitHub: la otra PC sacó esa versión. Hacé pull y volvé a correr la versión.`);
  console.log(`Revisión previa: ${tag} se puede sacar desde acá.`);
}

/** The ficha (and README) for version X in the versions repo: commit and push, retrying once after a rebase. */
function writeVersion(version) {
  const tag = `v${version}`;
  requireVersionsOnMain();
  syncVersions();
  const defaults = defaultsFromRepo(repo);
  const ficha = readFicha(versionsRepo, id) ?? { id, ...defaults, latest: null, versions: [] };
  const prev = tryGit(repo, ["describe", "--tags", "--abbrev=0", "--match", "v[0-9]*", `${tag}^`]);
  const entry = newEntry({ repo, version, prevTag: prev.ok ? prev.out : null, platform: currentPlatform() });
  const updated = addVersion(ficha, entry);
  if (updated === ficha) {
    // Already written: maybe a publish whose push failed. Push what is pending.
    pushVersions(`${ficha.name} ${version}`);
    return;
  }
  writeFicha(versionsRepo, updated);
  const appsDir = path.join(versionsRepo, "apps");
  const fichas = fs
    .readdirSync(appsDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => readFicha(versionsRepo, f.slice(0, -5)))
    .filter((f) => f?.name && f.latest);
  fs.writeFileSync(path.join(versionsRepo, "README.md"), renderReadme(fichas));
  const paths = [`apps/${id}.json`, "README.md"];
  git(versionsRepo, "add", "--", ...paths);
  // Only these two files, whatever else is staged in the clone.
  git(versionsRepo, "commit", "-q", "-m", `${updated.name} ${version}`, "--", ...paths);
  pushVersions(`${updated.name} ${version}`);
}

function publish(version) {
  const tag = `v${version}`;
  if (!tryGit(repo, ["rev-parse", "-q", "--verify", `refs/tags/${tag}`]).ok) stop(`No existe el tag ${tag} en este repo.`);
  // By name only: `main` and this tag. Never --all or --tags (private local tags exist).
  // --no-follow-tags: with push.followTags set, git would also push every annotated tag main reaches.
  const main = tryGit(repo, ["push", "-q", "--no-follow-tags", "origin", "main"], { timeoutMs: NET_TIMEOUT });
  if (!main.ok) stop(`No se pudo subir main a GitHub:\n${main.err}`);
  const t = tryGit(repo, ["push", "-q", "--no-follow-tags", "origin", `refs/tags/${tag}`], { timeoutMs: NET_TIMEOUT });
  if (!t.ok) stop(`No se pudo subir el tag ${tag} a GitHub:\n${t.err}`);
  console.log(`GitHub: main y ${tag} subidos.`);
  writeVersion(version);
}

if (flag("--preflight")) {
  const version = value("--version");
  if (!version) stop("Falta --version X.");
  preflight(version);
} else if (flag("--seed")) {
  const version = confVersion();
  if (!tryGit(repo, ["rev-parse", "-q", "--verify", `refs/tags/v${version}`]).ok) stop(`No existe el tag v${version} (la versión de ${appConf(repo).file}).`);
  writeVersion(version);
} else {
  const version = value("--version");
  if (!version) stop("Falta --version X.");
  publish(version);
}

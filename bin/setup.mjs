#!/usr/bin/env node
// Registers this clone of app-versions on this computer: run it once after cloning.
//   node bin/setup.mjs
import path from "node:path";
import { fileURLToPath } from "node:url";
import { userEmail } from "../lib/git.mjs";
import { homeDir, readConfig, writeConfig } from "../lib/home.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const home = homeDir();
const cfg = readConfig(home);
cfg.versionsRepo = repo;
writeConfig(home, cfg);
console.log(`Repo de versiones registrado en ${path.join(home, "config.json")}:\n  ${repo}`);

const email = userEmail(repo);
if (!email.endsWith("@users.noreply.github.com")) {
  console.log(
    `\nOjo: los commits de este repo son públicos y el mail configurado es "${email || "(ninguno)"}".\n` +
      `Usá el mail noreply de GitHub: git -C "${repo}" config user.email <id>+<usuario>@users.noreply.github.com`,
  );
}

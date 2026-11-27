import { test } from "node:test";
import assert from "node:assert/strict";
import { renderReadme } from "../lib/readme.mjs";

const ficha = (name, latest, platforms) => ({
  id: name.toLowerCase(),
  name,
  repo: `https://github.com/u/${name}`,
  platforms,
  latest,
  versions: [{ version: latest, date: "2026-11-27T15:04:05Z" }],
});

test("the README lists every app sorted by name, with setup steps", () => {
  const md = renderReadme([ficha("AlphaTerm", "0.8.2", ["windows", "linux"]), ficha("AlphaDisk", "0.2.0", ["windows", "linux"])]);
  assert.match(md, /\| AlphaTerm \| 0\.8\.2 \| 2026-11-27 \| Windows, Linux \| \[repo\]\(https:\/\/github\.com\/u\/AlphaTerm\) \|/);
  assert.ok(md.indexOf("| AlphaDisk |") < md.indexOf("| AlphaTerm |"));
  assert.match(md, /## Setup on a new computer/);
  assert.match(md, /node bin\/setup\.mjs/);
  // An assistant on the new computer finds the same steps, spelled out for it, in CLAUDE.md.
  assert.match(md, /\[CLAUDE\.md\]\(CLAUDE\.md\)/);
});

test("an app without a public repo URL shows a dash", () => {
  const md = renderReadme([{ ...ficha("Fake", "1.0.0", ["linux"]), repo: null }]);
  assert.match(md, /\| Fake \| 1\.0\.0 \| 2026-11-27 \| Linux \| — \|/);
});

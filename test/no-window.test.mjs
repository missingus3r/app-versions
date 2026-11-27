import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Every child process started from bin/ or lib/ must pass windowsHide: true, or Windows flashes a console.
test("every spawn/execFile call passes windowsHide: true", () => {
  const files = ["bin", "lib"].flatMap((d) => fs.readdirSync(path.join(root, d)).filter((f) => f.endsWith(".mjs")).map((f) => path.join(root, d, f)));
  assert.ok(files.length > 0);
  const bad = [];
  for (const f of files) {
    const text = fs.readFileSync(f, "utf8");
    // Function calls only: `regex.exec(` and other methods are not child processes.
    const re = /(?<![.\w])(spawn|spawnSync|execFile|execFileSync|execSync|exec)\(/g;
    let m;
    while ((m = re.exec(text))) {
      // The call's text up to its closing parenthesis at depth 0.
      let depth = 0;
      let i = m.index + m[0].length - 1;
      for (; i < text.length; i++) {
        if (text[i] === "(") depth++;
        else if (text[i] === ")" && --depth === 0) break;
      }
      const call = text.slice(m.index, i + 1);
      if (!/windowsHide:\s*true/.test(call)) bad.push(`${path.relative(root, f)}: ${call.split("\n")[0]}`);
    }
  }
  assert.deepEqual(bad, []);
});

// On Windows, `detached: true` is DETACHED_PROCESS: its children that get real stdio open a console of their own.
test("detached is never set for Windows", () => {
  const files = ["bin", "lib"].flatMap((d) => fs.readdirSync(path.join(root, d)).filter((f) => f.endsWith(".mjs")).map((f) => path.join(root, d, f)));
  const bad = files.filter((f) => /detached:\s*true/.test(fs.readFileSync(f, "utf8")));
  assert.deepEqual(bad.map((f) => path.relative(root, f)), []);
});

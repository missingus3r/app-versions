// status/<id>.json in the local folder: the only thing an app reads to show its update notice.
// Written atomically (a .tmp file renamed over it), so an app never reads half a file.
import fs from "node:fs";
import path from "node:path";

const statusFile = (home, id) => path.join(home, "status", `${id}.json`);

/** The status, or null when missing or unreadable. */
export function readStatus(home, id) {
  try {
    return JSON.parse(fs.readFileSync(statusFile(home, id), "utf8"));
  } catch {
    return null;
  }
}

export function writeStatus(home, id, status) {
  const file = statusFile(home, id);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(status, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

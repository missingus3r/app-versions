// Version numbers are plain X.Y.Z; each part compares as a number (0.8.10 > 0.8.9).

/** Splits "X.Y.Z" into three numbers, or throws. */
export function parseVersion(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v).trim());
  if (!m) throw new Error(`Versión inválida: ${v} (se espera X.Y.Z)`);
  return m.slice(1).map(Number);
}

/** -1 if a < b, 0 if equal, 1 if a > b. */
export function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

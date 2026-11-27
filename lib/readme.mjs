// README.md of the versions repo, regenerated on every publish.

const platformName = { windows: "Windows", linux: "Linux" };

export function renderReadme(fichas) {
  const rows = [...fichas]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((f) => {
      const date = (f.versions?.find((v) => v.version === f.latest)?.date ?? "").slice(0, 10);
      const platforms = (f.platforms ?? []).map((p) => platformName[p] ?? p).join(", ");
      return `| ${f.name} | ${f.latest} | ${date} | ${platforms} | ${f.repo ? `[repo](${f.repo})` : "—"} |`;
    });
  return `# app-versions

The latest version of each of my apps, with what every version changed (\`apps/<app>.json\`), plus the
scripts that keep them in sync between computers:

- Making a release publishes it here (the app's \`release.mjs\` calls \`bin/publish.mjs\`).
- When an app opens, it runs \`bin/check.mjs\`. If a newer version is published and the app's code on that
  computer is clean (on \`main\`, nothing uncommitted or unpushed), \`bin/update.mjs\` moves the code to
  that version's tag and rebuilds it. Otherwise nothing is touched and the app says why.

| App | Latest | Date | Platforms | Repo |
|---|---|---|---|---|
${rows.join("\n")}

## Setup on a new computer

1. Clone this repo anywhere and register it: \`node bin/setup.mjs\`.
2. Commits here are public: use your GitHub noreply address
   (\`git config user.email <id>+<user>@users.noreply.github.com\`).
3. For each app: clone its repo, then build the current version once with its release script and
   \`--misma\` (\`build-release.bat --misma\` on Windows, \`./build-release.sh --misma\` on Linux). That
   registers where its code lives; from then on it updates itself when opened.

Needs Node 22 and git. Each app also needs what it needs to build (Rust, its system libraries).

An assistant (Claude Code) can do all of this by itself: the same steps, with the checks after each one
and when to stop and ask, are in [CLAUDE.md](CLAUDE.md) (in Spanish).
`;
}

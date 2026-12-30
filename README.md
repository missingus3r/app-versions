# app-versions

The latest version of each of my apps, with what every version changed (`apps/<app>.json`), plus the
scripts that keep them in sync between computers:

- Making a release publishes it here (the app's `release.mjs` calls `bin/publish.mjs`).
- When an app opens, it runs `bin/check.mjs`. If a newer version is published and the app's code on that
  computer is clean (on `main`, nothing uncommitted or unpushed), `bin/update.mjs` moves the code to
  that version's tag and rebuilds it. Otherwise nothing is touched and the app says why.

| App | Latest | Date | Platforms | Repo |
|---|---|---|---|---|
| AlphaDisk | 0.2.6 | 2026-12-21 | Windows, Linux | [repo](https://github.com/missingus3r/AlphaDisk) |
| AlphaHouse | 0.7.0 | 2026-12-04 | Windows | [repo](https://github.com/missingus3r/AlphaHouse) |
| AlphaSavings | 0.8.0 | 2026-12-30 | Windows, Linux | [repo](https://github.com/missingus3r/alphasavings) |
| AlphaStudio | 0.2.0 | 2026-12-23 | Windows, Linux | [repo](https://github.com/missingus3r/AlphaStudio) |
| AlphaTerm | 0.8.5 | 2026-12-11 | Windows, Linux | [repo](https://github.com/missingus3r/AlphaTerm) |

## Setup on a new computer

1. Clone this repo anywhere and register it: `node bin/setup.mjs`.
2. Commits here are public: use your GitHub noreply address
   (`git config user.email <id>+<user>@users.noreply.github.com`).
3. For each app: clone its repo, then build the current version once with its release script and
   `--misma` (`build-release.bat --misma` on Windows, `./build-release.sh --misma` on Linux). That
   registers where its code lives; from then on it updates itself when opened.

Needs Node 22 and git. Each app also needs what it needs to build (Rust, its system libraries).

An assistant (Claude Code) can do all of this by itself: the same steps, with the checks after each one
and when to stop and ask, are in [CLAUDE.md](CLAUDE.md) (in Spanish).

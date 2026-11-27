# app-versions

Repo público de versiones de las apps del autor y el actualizador que las mantiene iguales en sus dos PCs (Windows 11
y Ubuntu con GNOME). Cada app (AlphaTerm, AlphaDisk…) tiene su ficha en `apps/<id>.json`. Al abrir una app, esta
corre `bin/check.mjs`. Si hay una versión publicada más nueva y el código de esa PC está limpio, `bin/update.mjs` lleva
el clon de la app al tag exacto y la recompila. Sacar una versión en una PC la publica (`bin/publish.mjs`, lo llama el
`scripts/release.mjs` de cada app), y la otra PC se actualiza sola la próxima vez que abre la app.

## Poner en marcha una PC nueva (o una que todavía no lo tiene)

Esto es para hacerlo de punta a punta sin preguntar, salvo donde dice **parar y preguntar**. Sirve igual en Linux y en
Windows; donde cambia, está aclarado. Después de cada paso, mirar la salida: si no es la esperada, parar y contar qué
pasó.

### 0. Lo que tiene que haber

- `node --version` da 22 o más, y `git --version` anda.
- Para compilar las apps: Rust (`~/.cargo/bin/cargo --version`; los scripts lo agregan al PATH solos) y, en Linux, los
  paquetes de Tauri (`libwebkit2gtk-4.1-dev`, `build-essential`, `libssl-dev`, `libayatana-appindicator3-dev`,
  `librsvg2-dev`). Si falta algo de esto, **parar y preguntar** antes de instalar nada.

### 1. Este repo

Si esta PC todavía no tiene un clon (buscar uno antes: `ls -d ~/app-versions ~/*/app-versions 2>/dev/null`), clonarlo
en la carpeta personal: `git clone https://github.com/missingus3r/app-versions.git ~/app-versions`. Después, en el clon:

```bash
git config user.email 17792815+missingus3r@users.noreply.github.com
node bin/setup.mjs
```

- `setup.mjs` registra el clon en la carpeta de esta PC (nunca va al repo): en Linux `~/.local/share/app-versions`
  (o `$XDG_DATA_HOME/app-versions` si es absoluto), en Windows `%LOCALAPPDATA%\app-versions`.
- Esperado: «Repo de versiones registrado en …/config.json», sin el aviso del mail.
- El mail noreply va porque los commits de este repo son públicos. Nunca el mail personal.

### 2. Cada app

Las apps son las fichas de `apps/*.json`: el `repo` de GitHub, las `platforms` en que corre y el comando `rebuild`
(hoy `node scripts/release.mjs --misma`). Hacer esto para cada ficha cuya `platforms` incluya este sistema:

1. **Encontrar el clon de la app en esta PC.** El autor programa en las dos, así que suele estar: buscar una carpeta con
   el nombre de la app que sea un repo git con ese `origin`. Por ejemplo
   `find ~ -maxdepth 3 -type d -name AlphaTerm -not -path '*/node_modules/*'`, y después
   `git -C <carpeta> remote get-url origin`. Si no hay ninguno, clonarlo al lado de las otras apps (o en la carpeta
   personal) y decir dónde quedó.
2. **Revisar que esté limpio**, sin tocar nada:
   - `git -C <app> status --porcelain` tiene que salir vacío;
   - `git -C <app> rev-parse --abbrev-ref HEAD` tiene que decir `main`.

   Si hay cambios, otra rama o commits sin subir, **parar y preguntar**: son trabajo del autor. Nunca hacer `stash`,
   `reset`, `checkout --` ni nada que los descarte o los mueva.
3. **Traer lo último:** `git -C <app> pull --ff-only`. Si falla (por ejemplo porque las ramas se separaron), **parar y
   preguntar**. Nunca forzar.
4. **Instalar las dependencias si faltan:** si no existe `<app>/node_modules`, correr `npm ci` en la app.
5. **Compilar e instalar la versión que quedó**, desde la carpeta de la app, con el `rebuild` de la ficha: en Linux
   `./build-release.sh --misma`, en Windows `build-release.bat --misma` (los dos llaman a
   `node scripts/release.mjs --misma`). Tarda unos minutos y es en primer plano: no lanzar dos compilaciones a la vez.
   Esperado: «… instalada en …». La instalación registra la app en `config.json` (`apps.<id>.repo`), y desde ahí la app
   se actualiza sola.

### 3. Comprobar

Para cada app, con la versión de `<app>/src-tauri/tauri.conf.json` (en las apps Electron, que no tienen
`src-tauri`, la de `<app>/package.json`):

```bash
node bin/check.mjs <id> --current <esa versión>
cat ~/.local/share/app-versions/status/<id>.json
```

En Windows el estado está en `%LOCALAPPDATA%\app-versions\status\<id>.json`.

- Esperado: `"state": "up-to-date"`.
- Pasar siempre la versión real: con una más vieja, el chequeo arranca una actualización de verdad.
- Si dice `blocked`, el `reason` explica por qué (`dirty`, `unpushed`, `branch`, `ahead-of-version`, `diverged`,
  `no-repo`, `no-tag`, `git-error`). Contarlo y **preguntar** antes de cambiar nada.

Al final, decirle al autor qué apps quedaron listas, dónde está cada clon y cualquier cosa que haya quedado sin hacer.

## Reglas

- **No sacar versiones al poner en marcha una PC.** Solo `--misma`, nunca `release.mjs --patch|--minor|--major`: esos
  publican una versión nueva en GitHub y acá.
- En los repos de las apps, nunca `git push --all` ni `git push --tags`: hay ramas y tags privados (`privado/*`) que
  no se suben. Las versiones suben `main` y su tag **por nombre**; lo hace `publish.mjs`.
- En este repo:
  - `apps/*.json` y el `README.md` no se editan a mano. El README se genera (`lib/readme.mjs`) cada vez que se publica.
  - `docs/` está ignorado: son notas privadas que no se suben.
  - En la PC con Windows hay una rama local `privado/historial` que nunca se sube.
- Nada personal en lo que se sube: ni nombres, ni rutas de la PC, ni el mail personal.

## Para trabajar en este repo

- Node 22 sin dependencias. Tests: `npm test` (`node --test`). Simulan dos PCs con repos de mentira.
- `bin/setup.mjs`: registra el clon. `bin/check.mjs`: chequeo al abrir. `bin/update.mjs`: actualización (tag exacto y
  `rebuild`). `bin/publish.mjs`: `--preflight`, publicar, `--seed`.
- `lib/app-conf.mjs`: nombre, versión y plataformas de cada app. Las Tauri los tienen en `src-tauri/tauri.conf.json`;
  las Electron (AlphaHouse), en `package.json`, que puede acotar las plataformas con `"appVersions": { "platforms": […] }`.
- Carpeta de cada PC: `config.json`, `status/<id>.json` (lo único que leen las apps), `logs/` (un registro por
  actualización) y `locks/`. `APP_VERSIONS_HOME` la reemplaza para pruebas.

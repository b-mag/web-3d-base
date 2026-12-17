# web-3d-base

A local wizard that generates modular TypeScript starter projects for 3D (and 2D) business web
applications. It asks a fixed set of questions, recommends a stack, lets you override any component,
and writes the project to a folder you choose.

Template allows user to select from 3 scenarios ( simple vertical slice) to help the end to end test of the tech stack:  Scenario 1: Think the Dune RTS from 90s, Scenario 2: untested-trucking management tool, Scenario 3: Emergency Management tool.  The following are some screenshots:

Scenario 3: Emergency Management Tool Vertical Slice Template project:
<img width="1892" height="972" alt="Screenshot 2026-12-16 210847" src="https://github.com/user-attachments/assets/148c5100-0ddd-4d0b-9c34-cc86c63dd23b" />

<img width="1901" height="951" alt="Screenshot 2026-12-16 210810" src="https://github.com/user-attachments/assets/47e7d894-9cfb-425a-a0b9-bd75a34e0d13" />

<img width="1907" height="981" alt="Screenshot 2026-12-16 211007" src="https://github.com/user-attachments/assets/99af01ff-8f05-4537-a332-1d91122a6f1a" />

Scenario 1: 90s style RTS
<img width="1400" height="820" alt="dev_screenshots_03" src="https://github.com/user-attachments/assets/5ca587d1-7421-42e1-8737-f0a294cf8e41" />






> **Status: phase 8 complete — all planned phases are done.** The wizard, rules engine and generator are complete and tested. Generated projects
> contain a working, tested frontend (web shell in the chosen layout, React Three Fiber viewport with a sample .glb,
> lighting, shadows, FPS overlay, selection, gizmo, inspector, undo/redo, scenario plug-ins) and, when the answers
> call for them: a Node.js + Fastify server, JSON-file or SQLite + Drizzle storage, .glb uploads with Meshopt/Draco
> compression, multi-user live sync, OIDC sign-in (Keycloak in Docker by default) with viewer / operator / admin roles,
> and an external data feed (REST polling or Server-Sent Events, with a simulated truck fleet). 3D projects can include
> RTS-SILICON, a deletable sanity-check scenario (harvesters, an AI rival, sabotage, CO-OP / VS for multi-user, a curved
> alien planet) plus a script that generates its models with your Meshy API key, and RTS-TRUCKING, a fleet
> dispatcher's live map of simulated US trucks (real street/satellite map, 2D/3D, practice telematics APIs, safety
> flags and incident logging), and RTS-EMERGENCY, hurricane-aftermath mission planning (routes and areas with altitude
> bands and time windows, live conflict detection, a rehearsal timeline and practice situation feeds with surprise events). Scenarios follow the stack: their
> simulations and practice data APIs (`scenarios/<name>/runtime`) run in apps/server when the project has one (and live
> sync), otherwise in the browser.

## What you need

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 22 LTS or newer (24 recommended) | https://nodejs.org |
| Docker Desktop | Any recent version | Only needed later, for projects that use Keycloak sign-in |

## Quick start (Windows)

```bat
scripts\win\install.bat          rem npm packages + Playwright browser (first time only)
scripts\win\start-generator.bat  rem opens the wizard at http://127.0.0.1:4300
```

Projects are written next to this folder by default (e.g. `C:\Users\you\VS Code Projects\my-app`).
Use **Browse** on the last step to pick another folder. The generator never writes into a folder
that already contains files.

| Script | What it does |
| --- | --- |
| `scripts\win\install.bat` | Checks Node.js, installs packages and the Playwright Chromium browser |
| `scripts\win\start-generator.bat` | Builds the wizard and serves it with the generator service on port 4300 |
| `scripts\win\dev.bat` | Hot-reload mode for working on the generator itself (wizard on port 5173) |
| `scripts\win\test.bat` | Type check, unit tests, end-to-end tests |
| `scripts\win\verify-templates.bat` | Generates eight sample projects into `.generated\` and runs install, type check and unit tests in each (add `--e2e` for their browser tests) |

On macOS/Linux use the npm scripts directly: `npm install`, `npm start`, `npm run test:all`.

## How the wizard decides

1. **Requirements** — up to 10 questions. Later questions appear only when earlier answers make them
   relevant (e.g. sign-in is asked only when a backend is needed). The live panel on the right shows
   the stack changing as you answer.
2. **Screen layout** — three common shells: immersive viewport + HUD, sidebar + viewport + inspector,
   top bar + viewport + bottom panel. One is recommended from your answers.
3. **Stack** — every component with the reason it was chosen. Change any of them with its dropdown.
   Greyed-out options are planned but not in this build (e.g. Babylon.js, KTX2 textures). If a change
   breaks a dependency (e.g. real-time sync without a backend), the conflict is shown with one-click
   fixes and Generate stays disabled until it is resolved.
4. **Generate** — project name and output folder.

Key rules (all in `packages/stack-rules/src/recommend.ts`):

- **Backend (Node.js + Fastify)** when there are several users, server-side saving, an external data
  feed or runtime model uploads.
- **Database (SQLite + Drizzle ORM)** for multi-user data, uploads or roles. SQLite is built into Node.js
  (no native modules, no downloads); Drizzle also supports PostgreSQL and MySQL for later.
  Single-user server storage uses lightweight JSON files instead.
- **Real-time sync (WebSocket, server-authoritative)** when users share live data, or to relay an
  external push stream to the browser.
- **Camera navigation**: map-style panning for large outdoor areas, orbit otherwise.
- **Mesh compression**: Draco when phones are targeted, Meshopt otherwise.
- **Sign-in**: OIDC with a local Keycloak in Docker by default (Entra ID, Auth0 or any OIDC provider
  selectable). Roles: viewer / operator / admin.
- **RTS-SILICON sanity-check scenario** is included for 3D projects unless excluded. It exercises every
  selected component so you can prove the stack works, then delete its folder.

## Repository layout

```
packages/stack-rules     Questions, component catalog, recommendation rules, conflict checks, module plan (pure TypeScript)
apps/generator-service   Fastify service: validates the spec and writes the project (localhost only)
  templates/             Source code copied into generated projects (core, storage, engine-r3f, web, e2e, scripts)
  src/scaffold/          Decides which templates a stack gets and generates package.json, configs and README
  scripts/               build-sample-model.ts (the sample truck .glb), verify-templates.ts
apps/wizard              React + Vite wizard UI
e2e/                     Playwright end-to-end tests (real browser + real service)
scripts/win/             Windows launchers
```

## Tests

```bat
scripts\win\test.bat
```

- **Unit tests (Vitest)** — the rules engine is checked against *every reachable combination of answers*:
  each must produce a conflict-free stack of available components with a reason for every choice.
  The service is tested for path safety, refusing non-empty folders, atomic writes and localhost-only
  access. Wizard state and components are tested with Testing Library.
- **End-to-end tests (Playwright)** — drive the production build in Chromium: default flow, a
  truck-tracking flow (multi-user, feed, SSO, roles), a 2D flow, conflict fixing, the disabled KTX2
  option, refusing a non-empty folder and the folder picker. Generated output is checked on disk in
  `.e2e-output/`. If a test fails, open `playwright-report\index.html` for screenshots and traces.

## What a generated project contains

```
apps/web               React shell in the chosen layout: toolbar, scene list, inspector, activity log, status bar
packages/core          Scene document (JSON), validated commands, undo/redo, event bus, app API (window.app), scenario registry
packages/storage       SceneRepository interface, browser/memory adapters, autosave
packages/engine-r3f    Viewport: orbit/map camera, sky, lighting, soft shadows, .glb loading (Meshopt + Draco, no CDN),
                       click-to-select, selection ring, move/rotate/scale gizmo, frame-rate sampling
apps/server            (when needed) Fastify API: scenes with revisions, .glb uploads, hosts the built web app
packages/db            (when needed) Drizzle ORM on Node's built-in SQLite — no native modules or downloads
tools/asset-pipeline   (3D) .glb cleanup + Meshopt/Draco compression (WASM), used by uploads and a CLI
packages/realtime      (multi-user) server-authoritative live sync over WebSocket, presence, conflict-free rebasing
packages/auth          (sign-in) OIDC Authorization Code + PKCE in the browser, JWT verification and roles on the server
packages/feeds         (external data) REST polling / SSE adapters, simulated truck fleet, feed -> scene commands
infra/keycloak         (Keycloak) Docker Compose + realm with viewer / operator / admin test users
e2e/                   Playwright tests + a test-only scenario (so deleting RTS-SILICON never breaks tests)
scripts/win            install / start-web / build / test .bat files
```

Each generated project has its own README with install steps, what to check, how the modules fit together,
and a worked example of adding a truck-tracking scenario.

The sample model (`templates/web/public/models/sample-truck.glb`) is generated by
`npm run build:sample-model -w @web3d/generator-service`, so it has no licence restrictions.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `GENERATOR_PORT` | `4300` | Service port |
| `GENERATOR_HOST` | `127.0.0.1` | Bind address (keep it local — the service writes files) |
| `GENERATOR_OUTPUT_DIR` | parent folder of this repo | Default output folder |
| `PW_CHANNEL` | (Playwright Chromium) | Set to `chrome` to run e2e tests in installed Google Chrome |

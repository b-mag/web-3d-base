# RTS-SILICON

A small Dune 2-style operation that proves every part of the stack works: harvesters collect pure silicon on a
curved alien planet and haul it to a refinery for credits, an AI rival does the same, and saboteurs knock out each
other's equipment.

**This folder is disposable.** Delete `scenarios/rts-silicon` and `tools/meshy` when you start your own
application. Nothing else imports them, and every test keeps passing.

## How to play

| Do this | To |
| --- | --- |
| Click one of your units | Select it (Shift+click adds or removes) |
| Shift+drag | Box-select your units |
| **H** | Select all your harvesters |
| Click silicon (the glittering ground) | Send selected harvesters to harvest there |
| Click the ground | Move the selected units |
| Click an enemy harvester or refinery | Send selected saboteurs to destroy it / take the refinery offline for 25 s |
| Click your own refinery | Send selected harvesters back to unload |
| Right-click or **Esc** | Clear the selection |

Open it from the **Scenario** menu in the toolbar (or add `?scenario=rts-silicon` to the address). It has its own
scene, separate from the main scene with the sample model.

Harvested ground turns dark and scorched, then slowly grows back. The AI warns you in the activity log when it is
building a saboteur. **Sand shark** mode means unlimited credits and instant builds; use **Spawn 100** to load-test
the renderer and the sync. **New planet** starts over with a new seed.

### More than one person

With live sync, everyone who opens the app chooses:

- **CO-OP**: control the same base as the first person (shared credits, shared units).
- **VS**: get your own refinery and harvesters at another corner of the planet, like Dune 2.

Viewers (when roles are on) spectate. The simulation (`runtime/index.ts`) runs at 10 ticks per second **on the
server** when the project has multi-user live sync, and **in your browser** otherwise. It publishes snapshots to the
hidden scene entities `rts:world` and `rts:silicon`; browsers send orders through their own `rts:orders:<user>` entity
and smooth the snapshots. The world is part of RTS-SILICON's own scene, so it is saved like everything else and
survives a reload or a server restart.

## How it is built

```
runtime/index.ts     the simulation: reads orders, steps the world, publishes snapshots (server or browser)
src/
  config.ts          rules, factions, start spots, curvature, Sand shark settings
  sim/               pure simulation (no three.js): terrain, world, orders, step (units, AI), snapshot encoding
  net/session.ts     reading snapshots, sending orders, interpolation (the browser side)
  view/              three.js: terrain + silicon overlay shader, instanced units, buildings, props, particles,
                     effects, atmosphere (sky, moons, skyline, ash), post-processing, picking and box select
  ui/                command panel, toolbar status, styles
  index.tsx          the scenario definition (panels, viewport, camera, curvature)
```

The curvature is applied in each material's vertex shader by `@app/engine-r3f` (`curveMaterial`), so the
simulation and picking stay flat. Units are drawn with instancing, so thousands of harvesters cost a handful of
draw calls.

## Models

Every model is built in code (`src/view/models.ts`), so the scenario works with no downloads. Any
`assets/models/<name>.glb` replaces the code-built version of that name: `harvester`, `refinery`, `saboteur`,
`crystal`, `rock`, `wreck`. Models are scaled to fit automatically and tinted with the faction colour.

### Generating them with Meshy

```bat
setx MESHY_API_KEY "your-key"                    rem once, then open a new Command Prompt
scripts\win\generate-models.bat --dry-run        rem what it will do and cost (sends nothing)
scripts\win\generate-models.bat                  rem generate everything that is missing
scripts\win\generate-models.bat --only=harvester
scripts\win\generate-models.bat --force=harvester   rem regenerate one you already have
scripts\win\generate-models.bat --budget=100     rem refuse to spend more than 100 credits
```

(`npm run models -- --dry-run` works the same on any OS.) Each model costs about 30 credits (mesh plus 2K PBR
textures); all six cost about 180. The script checks your balance first, never spends more than the budget
(default 400), and remembers started tasks in `tools/meshy/.meshy-state.json` so an interrupted run resumes without
paying twice. The key is read from `MESHY_API_KEY` only and is never written to disk. Downloaded models are optimized
with `tools/asset-pipeline` when the project has it.

The prompts live in `assets/meshy-prompts.json` (grimy, industrial, rain-slick neo-noir). Edit them and use
`--force=<name>` to try again.

### A model faces the wrong way or is the wrong size

Create `assets/models/overrides.json`:

```json
{ "harvester": { "rotateY": 90, "scale": 1.1 } }
```

`rotateY` is in degrees; `scale` multiplies the automatic size. Harvesters drive towards their local +Z axis.

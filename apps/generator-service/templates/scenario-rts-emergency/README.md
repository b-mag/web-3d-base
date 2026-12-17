# RTS-EMERGENCY

Coordinating the response after a hurricane: plan air and ground missions on a real map, catch conflicts while you
plan, rehearse the plan on a timeline, and run it against practice situation feeds that keep changing — the way an
emergency operations centre works the hours after landfall. The storm (Hurricane Delia), the agency and every
person, asset and request are fictional; the towns and the map are real (Texas–Louisiana Gulf Coast).

Inspired by airspace-deconfliction and mission-planning tools (routes as 3D tubes, areas as blocks, a conflict list,
a timeline). It is civil, not military.

Open it from the **Scenario** menu in the toolbar (or add `?scenario=rts-emergency` to the address).
**This folder is disposable.** Delete `scenarios/rts-emergency` when you no longer need it.

## Working with it

- **Map** — 2D (flat, north up, symbols) or 3D (tilt, satellite imagery and terrain, airspace drawn as volumes from
  floor to ceiling; altitudes are drawn 6× taller than life so bands are easy to tell apart).
- **Plan** (left) — every route and area with its altitude band and time window. **+ New** → choose a type → click
  the map to place points → double-click or Enter to finish (Backspace removes a point, Esc cancels).
  Types: air route, air operating area, drone survey area, temporary flight restriction, ground convoy route, boat
  rescue area.
- **Details** (right) — tabs like a real planning tool: *Details* (name, type, use, status, assigned asset,
  controlling authority, frequency, notes), *Altitude and time* (floor, ceiling, corridor width, start, end, quick
  ±15 min / ±1 h shifts) and *Coordinates* (edit or remove points). Every change is undoable (Ctrl+Z) and, with
  multi-user sync, shared live. With nothing selected the panel shows the **situation board**: rescue requests,
  shelter space, power outages, river gauges, assets and supplies.
- **Conflicts** — found as you plan: two air items that overlap on the map *and* in altitude *and* in time; storm
  cells on air items active within the hour; unknown drones inside low air items; closures or flood water on convoy
  routes; missions whose asset is out of service. Click one to fly to it.
- **Timeline** (bottom) — mission bars with conflict hatching. Drag to rehearse any moment (assets move along their
  missions on the map), **Rehearse ▶** plays it at 120×, **Live** returns to now. **Situation log** lists events.
- **Toolbar** — role (Planner / Approver / Viewer: shown, no effect yet), **Export** (GeoJSON and KML are listed
  but not available yet), the live/rehearsal clock and the conflict count.

## Surprise events

Every few minutes the feed throws something at you: a **levee breach** (new flood water and life-threat rescues), a
**rescue cluster**, a **storm cell** moving onshore, a **road washout**, a **shelter filling up**, an aircraft or boat
going **out of service**, or an **unauthorized drone**. **Inject event** (bottom panel) makes one happen now, for
drills. Change the plan to clear the conflicts they cause.

## How it is built

```
runtime/
  index.ts        practice situation feed at /api/scenarios/rts-emergency/… (server, or browser without one)
  situation.ts    the simulation: weather, floods, gauges, closures, outages, shelters, rescues, traffic, events
src/
  types.ts        plan items and feed shapes
  plan.ts         plan items in the scene (add/update/remove), conflict detection, asset positions over time
  client.ts       polls the feed, reads the plan, timeline time, drawing new items, roles
  view/           the map: plan items (2D lines/areas, 3D volumes), situation layers, symbols, drawing
  ui/             plan list, details tabs and situation board, timeline, toolbar, symbols
```

| Method and path | What it does |
| --- | --- |
| `GET situation` | Everything at once: storm, assets, other air traffic, weather, floods, gauges, closures, outages, shelters, rescue requests, depots, events |
| `GET plan-template` | The opening plan a new scene starts with |
| `POST rescues/:id` `{ status }` | Open, Assigned or Rescued |
| `POST surprise` | Make a surprise event happen now |

Event frequency: `SITUATION.eventEverySeconds` in `runtime/situation.ts`. Map pictures: see `packages/geo`.

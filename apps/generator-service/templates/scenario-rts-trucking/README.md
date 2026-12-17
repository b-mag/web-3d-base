# RTS-TRUCKING

A fleet dispatcher's live view: 60 simulated trucks drive real US Interstate routes in real time, and everything on
screen comes from a **practice telematics API** — the kind of API a real fleet-telematics provider offers. Use it to
demo the stack, or as the starting point for a real fleet product (swap the practice API for your provider's).

Open it from the **Scenario** menu in the toolbar (or add `?scenario=rts-trucking` to the address).

**This folder is disposable.** Delete `scenarios/rts-trucking` when you no longer need it; nothing else refers to it.
(`packages/geo`, the map, stays: other map scenarios use it.)

## What a dispatcher can do

- **See the whole fleet** on a real map: street or satellite tiles, **2D** (flat, north up, status chevrons) or **3D**
  (tilt and rotate, real terrain, truck models). Colours: green driving, grey stopped, blue at a customer, purple
  resting, amber needs attention, orange late, red flagged.
- **Filter and search** the fleet list (moving, stopped, needs attention, flagged; by unit, driver or place).
- **Select a truck** (map or list) for its driver, load (customer, freight, delivery window, **ETA and late risk**),
  **hours of service** (driving and on-duty time left), fuel, odometer, engine fault codes, reefer temperature,
  recent safety events and the remaining route.
- **Flag a vehicle** with a reason (kept with the project's data, visible to every dispatcher).
- **Log an incident** with the fields a carrier's safety team needs: vehicle, time, place, type, severity,
  description, injuries (count and details), police report number (required for collisions and injuries), whether
  the vehicle can still be driven, and who reported it. Track each incident as Open, Under review or Closed.
- **Watch the feeds**: safety events (speeding, harsh braking or cornering, lane departure, following distance),
  weather alerts (storms, snow, wind, fog, floods — they drift and slow trucks down) and traffic alerts (crashes,
  construction, congestion).
- **Send re-route** is shown but disabled: a real system sends the new route to the driver's in-cab device and waits
  for them to accept it — that's a later step.

## How it is built

```
runtime/              the practice telematics API (runs in apps/server, or in the browser without a server)
  index.ts            routes at /api/scenarios/rts-trucking/…  +  starts the fleet simulation
  fleet.ts            the simulated fleet: trips, speeds, hours of service, fuel, faults, reefers, alerts, events
  roads.ts            Interstate network and shortest-path routing
data/
  interstates.json    US Interstates (Natural Earth, public domain), simplified
  cities.ts           freight cities and the carrier's terminals
src/
  client.ts           polls the API every 2 s and smooths positions between polls
  view/FleetMap.tsx   map layers: trucks, selected route, alerts, safety events, Interstates
  ui/panels.tsx       fleet list, vehicle details, feeds, incident form, toolbar status
  types.ts            the API's shapes and the incident validation (shared by the API and the form)
```

### The practice API

| Method and path | What it returns |
| --- | --- |
| `GET vehicles` | Every truck: position, heading, speed, status, nearest place, ETA status, alerts, flag |
| `GET vehicles/:id` | One truck in full: load, hours of service, fuel, faults, reefer, remaining route, recent events |
| `POST vehicles/:id/flag` `{ reason }` / `DELETE vehicles/:id/flag` | Flag or unflag a truck |
| `POST vehicles/:id/reroute` | 501 — not available yet |
| `GET events?since=<ISO time>` | Safety events, newest first |
| `GET alerts` | Weather and traffic alerts (circles with a radius in km) |
| `GET incidents` / `POST incidents` / `PUT incidents/:id` `{ status }` | Incident reports (validated) |

Paths are relative to `/api/scenarios/rts-trucking/`. Try `http://127.0.0.1:3001/api/scenarios/rts-trucking/vehicles`
when the project has a server. Flags and incidents are stored with the stack's storage (database table
`scenario_records`, a JSON file in `data/scenarios/`, or browser storage).

**Using a real provider:** keep `src/` and replace the handlers in `runtime/index.ts` with calls to your provider
(keep their API key on the server — that is why the API runs in `apps/server` when there is one).

### Settings

- Fleet size, cruise speed, speed limit and number of alerts: `FLEET` in `runtime/fleet.ts`. `timeScale` (default 1,
  real time) speeds the whole simulation up for demos.
- Map pictures: see `packages/geo/src/sources.ts`. The defaults need no key: OpenStreetMap street tiles (fine for
  development; their policy forbids heavy use, so use a commercial provider in production), Sentinel-2 cloudless
  satellite imagery by EOX (CC BY 4.0) and AWS Terrain Tiles for elevation. Override them in `apps/web/.env.local`,
  e.g. `VITE_MAP_STREET_URL=…` and `VITE_MAP_STREET_ATTRIBUTION=…`.

All drivers, customers and loads are fictional.

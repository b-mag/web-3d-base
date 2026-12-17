/**
 * RTS-TRUCKING — a fleet dispatcher's live view.
 *
 * A simulated fleet of trucks drives real US Interstate routes in real time. Everything the screen shows comes
 * from a practice telematics API (../runtime): served by apps/server when the project has one, otherwise run in
 * the browser — the UI code is the same either way. Flag vehicles, log safety incidents (saved with the
 * project's data) and watch late-risk, hours-of-service, fault, reefer and weather alerts.
 *
 * Delete this folder when you no longer need it; nothing else refers to it.
 */
import type { AppApi, ScenarioDefinition } from '@app/core';
import type { ComponentType } from 'react';
import { startFleet } from './client';
import { FeedPanel, FleetPanel, FleetStatus, VehiclePanel } from './ui/panels';
import './ui/fleet.css';
import { FleetMap } from './view/FleetMap';

const scenario: ScenarioDefinition<ComponentType<{ api: AppApi }>> = {
  id: 'rts-trucking',
  name: 'RTS-TRUCKING',
  description: 'Live fleet tracking on a real map: trucks, loads, driver hours, safety events and incidents.',
  ownsScene: true,
  setup: ({ api }) => startFleet(api),
  panels: [
    { id: 'fleet', title: 'Fleet', region: 'side', component: FleetPanel },
    { id: 'vehicle', title: 'Vehicle', region: 'inspector', component: VehiclePanel },
    { id: 'feed', title: 'Alerts and incidents', region: 'bottom', component: FeedPanel },
    { id: 'status', title: 'Fleet status', region: 'toolbar', component: FleetStatus },
  ],
  viewport: FleetMap,
  // The map brings its own camera, sky and clipping for continent-to-street zoom.
  viewportOptions: { environment: 'custom', controls: 'none', clip: { near: 0.01, far: 60000 }, logDepth: true },
};

export default scenario;

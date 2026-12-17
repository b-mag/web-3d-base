/**
 * RTS-EMERGENCY — coordinating the response after a hurricane.
 *
 * Plan air and ground missions on a real map (routes and areas with altitude bands and time windows), see
 * conflicts as you plan, rehearse the plan on the timeline, and execute it against practice situation feeds
 * (weather, flooding, gauges, roads, power, shelters, rescue requests, other air traffic) that keep throwing
 * surprises. Inspired by airspace-deconfliction and mission-planning tools; civil, with a fictional storm and
 * agency. The plan lives in this scenario's scene (saved, undoable, shared live); the feeds come from ../runtime.
 *
 * Delete this folder when you no longer need it; nothing else refers to it.
 */
import type { AppApi, ScenarioDefinition } from '@app/core';
import type { ComponentType } from 'react';
import { startEmergency } from './client';
import './ui/emergency.css';
import { EmergencyToolbar, MissionPanel, PlanPanel, TimelinePanel } from './ui/panels';
import { EmergencyMap } from './view/EmergencyMap';

const scenario: ScenarioDefinition<ComponentType<{ api: AppApi }>> = {
  id: 'rts-emergency',
  name: 'RTS-EMERGENCY',
  description: 'Hurricane-aftermath mission planning: routes, areas, conflicts, timeline and live situation feeds.',
  ownsScene: true,
  setup: ({ api }) => startEmergency(api),
  panels: [
    { id: 'plan', title: 'Plan', region: 'side', component: PlanPanel },
    { id: 'mission', title: 'Details', region: 'inspector', component: MissionPanel },
    { id: 'timeline', title: 'Timeline', region: 'bottom', component: TimelinePanel },
    { id: 'toolbar', title: 'Emergency', region: 'toolbar', component: EmergencyToolbar },
  ],
  viewport: EmergencyMap,
  viewportOptions: { environment: 'custom', controls: 'none', clip: { near: 0.01, far: 60000 }, logDepth: true },
};

export default scenario;

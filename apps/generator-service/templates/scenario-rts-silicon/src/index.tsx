/**
 * RTS-SILICON — the sanity-check scenario.
 *
 * A small Dune 2-style operation on a curved alien planet: harvesters collect pure silicon and haul it to
 * refineries for credits, an AI rival does the same, and saboteurs can knock out each other's equipment.
 * It deliberately uses every part of the stack: the scene document and commands, storage (your session
 * resumes after a reload), multi-user sync (CO-OP or VS), roles (viewers spectate), the 3D engine
 * (curvature, instancing, shadows, .glb models) and the activity log.
 *
 * The simulation lives in ../runtime (on the server with multi-user live sync, otherwise in the browser).
 * Delete this folder (and tools/meshy) when you start building your own application — nothing else
 * refers to it, and every test keeps passing.
 */
import type { AppApi, ScenarioDefinition } from '@app/core';
import type { ComponentType } from 'react';
import { CURVATURE, START_SPOTS } from './config';
import { startSession } from './net/session';
import { CommandPanel, ToolbarStatus } from './ui/CommandPanel';
import './ui/rts.css';
import { BASE_VIEW, World3D } from './view/World3D';

const scenario: ScenarioDefinition<ComponentType<{ api: AppApi }>> = {
  id: 'rts-silicon',
  name: 'RTS-SILICON',
  description: 'Harvest pure silicon on a curved alien planet — a sanity check for the whole stack.',
  ownsScene: true,
  setup: ({ api }) => startSession(api),
  panels: [
    { id: 'command', title: 'RTS-SILICON', region: 'side', component: CommandPanel },
    { id: 'status', title: 'Credits', region: 'toolbar', component: ToolbarStatus },
  ],
  viewport: World3D,
  viewportOptions: {
    environment: 'custom',
    curvature: CURVATURE,
    controls: 'map',
    camera: { target: [START_SPOTS[0]![0], 0, START_SPOTS[0]![1]], offset: BASE_VIEW },
  },
};

export default scenario;

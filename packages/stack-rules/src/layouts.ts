import type { LayoutDefinition, LayoutId } from './types';

export const LAYOUTS: readonly LayoutDefinition[] = [
  {
    id: 'immersive-hud',
    name: 'Immersive viewport + HUD',
    summary: 'The 3D view fills the screen. Toolbars, status and selection details float on top.',
    bestFor: 'Applications where the 3D scene is the whole experience: viewers, simulations, walkthroughs.',
    regions: ['viewport', 'hud-top', 'hud-bottom', 'hud-corner'],
  },
  {
    id: 'sidebar-inspector',
    name: 'Sidebar + viewport + inspector',
    summary: 'Navigation and lists on the left, 3D view in the middle, properties of the selected item on the right.',
    bestFor: 'Operations dashboards and digital twins where users pick items from lists and edit details.',
    regions: ['sidebar', 'viewport', 'inspector'],
  },
  {
    id: 'topbar-bottompanel',
    name: 'Top bar + viewport + bottom panel',
    summary: 'App bar across the top, 3D view in the centre, a resizable panel below for logs, timelines or tables.',
    bestFor: 'Monitoring and tracking applications with a live event feed or timeline.',
    regions: ['topbar', 'viewport', 'bottom-panel'],
  },
];

export function getLayout(id: LayoutId): LayoutDefinition {
  const layout = LAYOUTS.find((l) => l.id === id);
  if (!layout) throw new Error(`Unknown layout: ${id}`);
  return layout;
}

export function isLayoutId(value: unknown): value is LayoutId {
  return typeof value === 'string' && LAYOUTS.some((l) => l.id === value);
}

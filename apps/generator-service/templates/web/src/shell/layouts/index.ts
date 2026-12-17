import type { ComponentType } from 'react';
import { ImmersiveHud } from './ImmersiveHud';
import { SidebarInspector } from './SidebarInspector';
import { TopbarBottomPanel } from './TopbarBottomPanel';
import type { ShellRegions } from './types';

export const LAYOUTS = {
  'immersive-hud': ImmersiveHud,
  'sidebar-inspector': SidebarInspector,
  'topbar-bottompanel': TopbarBottomPanel,
} satisfies Record<string, ComponentType<ShellRegions>>;

export type LayoutId = keyof typeof LAYOUTS;
export type { ShellRegions };

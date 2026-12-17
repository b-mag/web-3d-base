import type { SceneDocument, SceneEntity } from '@app/core';
import { createContext, useContext, useSyncExternalStore } from 'react';
import type { AppContext } from './bootstrap';

export type GizmoMode = 'translate' | 'rotate' | 'scale';

export interface UiState {
  gizmoMode: GizmoMode;
  setGizmoMode: (mode: GizmoMode) => void;
}

export const AppCtx = createContext<(AppContext & UiState) | null>(null);

export function useApp() {
  const ctx = useContext(AppCtx);
  if (!ctx) throw new Error('useApp must be used inside <App>.');
  return ctx;
}

export function useScene(): SceneDocument {
  const { api } = useApp();
  return useSyncExternalStore(api.store.subscribe, api.store.getScene);
}

export function useSelectedEntity(): SceneEntity | null {
  const { api } = useApp();
  const scene = useScene();
  const id = useSyncExternalStore(api.store.subscribe, api.store.getSelection);
  return id ? (scene.entities[id] ?? null) : null;
}

export function useSaveStatus() {
  const { saveStatus } = useApp();
  return useSyncExternalStore(saveStatus.subscribe, saveStatus.get);
}

/** False for view-only users (e.g. the viewer role in multi-user mode). */
export function useCanEdit(): boolean {
  const { api } = useApp();
  return useSyncExternalStore(api.store.subscribe, () => !api.store.isReadOnly());
}

const NO_USERS: never[] = [];

/** Live connection status and the people connected (empty when the app has no multi-user sync). */
export function useLive() {
  const { live } = useApp();
  const subscribe = live ? live.subscribe : () => () => {};
  const status = useSyncExternalStore(subscribe, () => live?.getStatus() ?? null);
  const users = useSyncExternalStore(subscribe, () => live?.getUsers() ?? NO_USERS);
  const you = useSyncExternalStore(subscribe, () => live?.getYou() ?? null);
  return { enabled: live !== null, status, users, you };
}

import type { AppApi } from '@app/core';
import type { LiveConnection } from './live-types';
import type { Session } from './session-types';

/** This application has no multi-user sync. */
export function createLive(_api: AppApi, _session: Session, _sceneId: string): LiveConnection | null {
  return null;
}

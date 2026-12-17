import type { AppApi } from '@app/core';
import { LiveClient, liveUrl } from '@app/realtime';
import type { LiveConnection } from './live-types';
import type { Session } from './session-types';

/** Multi-user sync with the server's live hub (WebSocket /api/live). */
export function createLive(api: AppApi, session: Session, sceneId: string): LiveConnection {
  const client = new LiveClient({ store: api.store, url: liveUrl(), sceneId, getToken: session.getToken });
  return {
    start: () => client.start(),
    stop: () => client.stop(),
    getStatus: client.getStatus,
    getUsers: client.getUsers,
    getYou: client.getYou,
    pendingCount: client.pendingCount,
    subscribe: client.subscribe,
  };
}

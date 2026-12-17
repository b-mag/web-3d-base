import websocket from '@fastify/websocket';
import { encode, type HubUser, type LiveHub } from '@app/realtime/server';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { SCENE_ID } from '../scene-store';

export type ResolveUser = (req: FastifyRequest) => HubUser | null | Promise<HubUser | null>;

/**
 * GET /api/live?scene=<id>  (WebSocket) — multi-user sync for one scene.
 * Messages are defined in packages/realtime/src/protocol.ts.
 */
export function liveRoutes(hub: LiveHub, resolveUser: ResolveUser): FastifyPluginAsync {
  return async (app) => {
    await app.register(websocket, { options: { maxPayload: 4 * 1024 * 1024 } });

    app.get<{ Querystring: { scene?: string } }>('/api/live', { websocket: true }, async (socket, req) => {
      // Queue messages that arrive while the room is loading.
      const early: string[] = [];
      let receive: ((raw: string) => void) | null = null;
      let disconnect: (() => void) | null = null;
      socket.on('message', (data) => (receive ? receive(String(data)) : early.push(String(data))));
      socket.on('close', () => disconnect?.());
      socket.on('error', () => {}); // a dropped connection also emits close, which cleans up

      const sceneId = req.query.scene ?? 'main';
      if (!SCENE_ID.test(sceneId)) {
        socket.send(encode({ t: 'error', error: 'Invalid scene id.' }));
        return socket.close(1008);
      }
      const user = await resolveUser(req);
      if (!user) {
        socket.send(encode({ t: 'error', error: 'Sign in to use live updates.' }));
        return socket.close(1008);
      }
      const handlers = await hub.connect(sceneId, { send: (d) => socket.send(d), close: () => socket.close() }, user);
      receive = handlers.receive;
      disconnect = handlers.disconnect;
      if (socket.readyState !== socket.OPEN) return handlers.disconnect();
      for (const raw of early.splice(0)) handlers.receive(raw);
    });
  };
}

let guests = 0;

/** Used when sign-in is off: everyone is a guest who can edit. */
export function guestUser(): HubUser {
  guests++;
  return { id: `guest-${guests}-${Math.random().toString(36).slice(2, 6)}`, name: `Guest ${guests}`, role: 'guest', canEdit: true, canReplace: true };
}

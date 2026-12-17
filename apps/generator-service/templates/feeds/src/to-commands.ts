import type { SceneCommand, SceneDocument, SceneEntity } from '@app/core';
import type { FeedRecord } from './types';

export interface ToCommandsOptions {
  /** Entity kind for feed items, e.g. "truck". */
  kind: string;
  /** Model to draw them with (omit for markers). */
  asset?: string;
  /** Prefix for entity ids so feed items never collide with user-made entities. */
  idPrefix?: string;
}

/**
 * Turns a batch of feed records into the scene commands that bring the scene up to date:
 * adds new items and replaces changed ones. Items are flagged `interpolate` so the viewport
 * glides them to new positions instead of jumping. Unchanged items produce no command.
 */
export function recordsToCommands(scene: SceneDocument | null, records: FeedRecord[], options: ToCommandsOptions): SceneCommand[] {
  const prefix = options.idPrefix ?? 'feed:';
  const commands: SceneCommand[] = [];
  for (const r of records) {
    const id = `${prefix}${r.id}`;
    const existing = scene?.entities[id];
    const entity: SceneEntity = {
      id,
      name: r.name,
      kind: options.kind,
      ...(options.asset ? { asset: options.asset } : {}),
      transform: {
        position: [r.x, 0, r.z],
        rotation: [0, ((r.heading ?? 0) * Math.PI) / 180, 0],
        scale: existing?.transform.scale ?? [1, 1, 1],
      },
      meta: {
        ...existing?.meta,
        source: 'feed',
        interpolate: true,
        animate: (r.speed ?? 0) > 0,
        ...(r.status !== undefined ? { status: r.status } : {}),
        ...(r.speed !== undefined ? { speed: r.speed } : {}),
        ...(r.data ?? {}),
      },
    };
    if (!existing) commands.push({ type: 'entity/add', entity });
    else if (JSON.stringify(existing) !== JSON.stringify(entity)) commands.push({ type: 'entity/replace', entity });
  }
  return commands;
}

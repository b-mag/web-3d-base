import { isTransform, type SceneDocument, type SceneEntity, type SceneSettings, type Transform } from './scene';

/**
 * Every change to the scene is a command. Commands are plain JSON so they can be logged,
 * undone, saved and sent over the network unchanged.
 */
export type SceneCommand =
  | { type: 'entity/add'; entity: SceneEntity }
  | { type: 'entity/remove'; id: string }
  | { type: 'entity/rename'; id: string; name: string }
  | { type: 'entity/transform'; id: string; transform: Partial<Transform> }
  | { type: 'entity/meta'; id: string; meta: Record<string, unknown> }
  /** Replaces an existing entity entirely (used when syncing and when undoing in multi-user mode). */
  | { type: 'entity/replace'; entity: SceneEntity }
  | { type: 'settings/update'; settings: Partial<SceneSettings> }
  | { type: 'scene/replace'; scene: SceneDocument };

export class CommandError extends Error {}

/** Pure function: returns a new document, never mutates the input. Throws CommandError when invalid. */
export function applyCommand(doc: SceneDocument, cmd: SceneCommand): SceneDocument {
  switch (cmd.type) {
    case 'entity/add': {
      if (doc.entities[cmd.entity.id]) throw new CommandError(`Entity ${cmd.entity.id} already exists.`);
      if (!isTransform(cmd.entity.transform)) throw new CommandError('Entity transform is invalid.');
      return { ...doc, entities: { ...doc.entities, [cmd.entity.id]: cmd.entity } };
    }
    case 'entity/remove': {
      requireEntity(doc, cmd.id);
      const { [cmd.id]: _removed, ...rest } = doc.entities;
      return { ...doc, entities: rest };
    }
    case 'entity/rename': {
      const e = requireEntity(doc, cmd.id);
      const name = cmd.name.trim();
      if (!name) throw new CommandError('Name cannot be empty.');
      return withEntity(doc, { ...e, name });
    }
    case 'entity/transform': {
      const e = requireEntity(doc, cmd.id);
      const transform = { ...e.transform, ...cmd.transform };
      if (!isTransform(transform)) throw new CommandError('Transform values must be finite numbers.');
      return withEntity(doc, { ...e, transform });
    }
    case 'entity/meta': {
      const e = requireEntity(doc, cmd.id);
      return withEntity(doc, { ...e, meta: { ...e.meta, ...cmd.meta } });
    }
    case 'entity/replace': {
      requireEntity(doc, cmd.entity.id);
      if (!isTransform(cmd.entity.transform)) throw new CommandError('Entity transform is invalid.');
      return withEntity(doc, cmd.entity);
    }
    case 'settings/update':
      return { ...doc, settings: { ...doc.settings, ...cmd.settings } };
    case 'scene/replace':
      return cmd.scene;
  }
}

function requireEntity(doc: SceneDocument, id: string): SceneEntity {
  const e = doc.entities[id];
  if (!e) throw new CommandError(`Entity ${id} does not exist.`);
  return e;
}

function withEntity(doc: SceneDocument, entity: SceneEntity): SceneDocument {
  return { ...doc, entities: { ...doc.entities, [entity.id]: entity } };
}

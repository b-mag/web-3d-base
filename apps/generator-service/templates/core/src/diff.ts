import type { SceneCommand } from './commands';
import type { SceneDocument } from './scene';

/**
 * The smallest list of entity-level commands that turns `from` into `to`. Used in multi-user mode so
 * undo/redo send only what changed instead of overwriting everyone's scene.
 */
export function diffScenes(from: SceneDocument, to: SceneDocument): SceneCommand[] {
  const commands: SceneCommand[] = [];
  for (const id of Object.keys(from.entities)) {
    if (!to.entities[id]) commands.push({ type: 'entity/remove', id });
  }
  for (const [id, entity] of Object.entries(to.entities)) {
    const before = from.entities[id];
    if (!before) commands.push({ type: 'entity/add', entity });
    else if (JSON.stringify(before) !== JSON.stringify(entity)) commands.push({ type: 'entity/replace', entity });
  }
  if (JSON.stringify(from.settings) !== JSON.stringify(to.settings)) commands.push({ type: 'settings/update', settings: to.settings });
  return commands;
}

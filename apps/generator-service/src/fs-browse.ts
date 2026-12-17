import { existsSync } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

export interface DirListing {
  path: string;
  parent: string | null;
  dirs: string[];
  /** Windows drive roots (C:\, D:\ ...) — empty on other platforms. */
  drives: string[];
}

export class BrowseError extends Error {}

/** Lists the sub-folders of a directory so the wizard can offer a folder picker. */
export async function listDirectories(dir: string, platform: NodeJS.Platform = process.platform): Promise<DirListing> {
  if (!path.isAbsolute(dir)) throw new BrowseError('Folder must be an absolute path.');
  const resolved = path.resolve(dir);
  let info;
  try {
    info = await stat(resolved);
  } catch {
    throw new BrowseError(`Folder not found: ${resolved}`);
  }
  if (!info.isDirectory()) throw new BrowseError(`Not a folder: ${resolved}`);

  let entries: import('node:fs').Dirent[] = [];
  try {
    entries = await readdir(resolved, { withFileTypes: true });
  } catch {
    // Unreadable folders (permissions) simply show no children.
  }
  const dirs = entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !e.name.startsWith('$') && e.name !== 'node_modules')
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));

  const parentPath = path.dirname(resolved);
  return {
    path: resolved,
    parent: parentPath === resolved ? null : parentPath,
    dirs,
    drives: platform === 'win32' ? windowsDrives() : [],
  };
}

function windowsDrives(): string[] {
  const drives: string[] = [];
  for (let c = 67; c <= 90; c++) {
    const root = `${String.fromCharCode(c)}:\\`;
    if (existsSync(root)) drives.push(root);
  }
  return drives;
}

import { randomBytes } from 'node:crypto';
import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { GeneratedFile } from './plan';

export class TargetError extends Error {}

export interface TargetStatus {
  path: string;
  parentExists: boolean;
  exists: boolean;
  empty: boolean;
}

export async function inspectTarget(parentDir: string, projectName: string): Promise<TargetStatus> {
  const target = path.join(parentDir, projectName);
  const parentExists = await isDirectory(parentDir);
  if (!(await exists(target))) return { path: target, parentExists, exists: false, empty: true };
  const empty = (await isDirectory(target)) && (await readdir(target)).length === 0;
  return { path: target, parentExists, exists: true, empty };
}

/**
 * Writes all files into <parentDir>/<projectName>. Files are written to a temporary sibling folder
 * first and renamed into place, so a failure never leaves a half-written project behind.
 * Refuses to touch a folder that already has content.
 */
export async function writeProject(parentDir: string, projectName: string, files: GeneratedFile[]): Promise<string> {
  if (!path.isAbsolute(parentDir)) throw new TargetError('Output folder must be an absolute path.');
  const status = await inspectTarget(parentDir, projectName);
  if (!status.parentExists) throw new TargetError(`Output folder does not exist: ${parentDir}`);
  if (status.exists && !status.empty) throw new TargetError(`Folder already exists and is not empty: ${status.path}`);

  const target = status.path;
  const temp = path.join(parentDir, `.${projectName}.tmp-${randomBytes(4).toString('hex')}`);
  try {
    for (const file of files) {
      const dest = safeJoin(temp, file.path);
      await mkdir(path.dirname(dest), { recursive: true });
      await writeFile(dest, file.content);
    }
    if (status.exists) await rm(target, { recursive: true }); // empty folder only (checked above)
    await rename(temp, target);
  } catch (err) {
    await rm(temp, { recursive: true, force: true });
    throw err;
  }
  return target;
}

/** Joins a project-relative path, refusing anything that would escape the project folder. */
export function safeJoin(root: string, relative: string): string {
  if (path.isAbsolute(relative) || relative.split(/[\\/]/).includes('..')) {
    throw new TargetError(`Unsafe file path in template: ${relative}`);
  }
  return path.join(root, ...relative.split('/'));
}

async function exists(p: string): Promise<boolean> {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

async function isDirectory(p: string): Promise<boolean> {
  try {
    return (await stat(p)).isDirectory();
  } catch {
    return false;
  }
}

import { LocalStorageRepository } from './local-storage';
import { MemoryRepository } from './memory';
import { RestRepository } from './rest';
import type { SceneRepository } from './types';

/** Matches the "State storage" choice in the generator. */
export type StorageKind = 'local-storage' | 'none' | 'server-json-file' | 'server-database';

export interface RepositoryResult {
  repo: SceneRepository;
  /** Set when the requested kind is not available and a fallback was used. */
  warning?: string;
}

export function createRepository(kind: StorageKind, options: { apiBase?: string; fetchImpl?: typeof fetch } = {}): RepositoryResult {
  const apiBase = options.apiBase ?? '/api';
  switch (kind) {
    case 'local-storage':
      return { repo: new LocalStorageRepository() };
    case 'none':
      return { repo: new MemoryRepository() };
    case 'server-json-file':
      return { repo: new RestRepository('Server (JSON files)', apiBase, options.fetchImpl) };
    case 'server-database':
      return { repo: new RestRepository('Server database', apiBase, options.fetchImpl) };
  }
}

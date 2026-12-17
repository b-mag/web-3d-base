import type { ProjectSpec } from '@web3d/stack-rules';

export interface DirListing {
  path: string;
  parent: string | null;
  dirs: string[];
  drives: string[];
}

export interface TargetStatus {
  path: string;
  parentExists: boolean;
  exists: boolean;
  empty: boolean;
}

export interface GenerateResult {
  path: string;
  files: string[];
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly details: string[] = [],
  ) {
    super(message);
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: init?.body ? { 'content-type': 'application/json' } : undefined,
    });
  } catch {
    throw new ApiError('The generator service is not running. Start it with scripts\\win\\start-generator.bat.');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body.error ?? `Request failed (${res.status}).`, body.details ?? []);
  return body as T;
}

export const api = {
  defaults: () => request<{ parentDir: string }>('/api/defaults'),
  listDirs: (path?: string) => request<DirListing>(`/api/fs/list${path ? `?path=${encodeURIComponent(path)}` : ''}`),
  target: (parentDir: string, projectName: string) =>
    request<TargetStatus>('/api/target', { method: 'POST', body: JSON.stringify({ parentDir, projectName }) }),
  generate: (parentDir: string, spec: ProjectSpec) =>
    request<GenerateResult>('/api/generate', { method: 'POST', body: JSON.stringify({ parentDir, spec }) }),
};

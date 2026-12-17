/** 'none' disables camera navigation (fixed camera). */
export type CameraControlsMode = 'orbit' | 'map' | 'none';
export type MeshCompression = 'meshopt' | 'draco' | 'none';
export type GizmoMode = 'translate' | 'rotate' | 'scale';

/** URL the Draco decoder is served from (see vite-plugin.ts). */
export const DECODER_PATH = '/decoders/draco/';

/**
 * Arguments for drei's useGLTF. Decoders are always enabled so a model compressed with either
 * method loads; the configured method only decides what the asset pipeline produces.
 */
export function gltfLoaderArgs(_compression: MeshCompression): { draco: string; meshopt: boolean } {
  return { draco: DECODER_PATH, meshopt: true };
}

export const DEG = Math.PI / 180;

export function toDegrees(radians: number): number {
  return Math.round((radians / DEG) * 100) / 100;
}

export function toRadians(degrees: number): number {
  return degrees * DEG;
}

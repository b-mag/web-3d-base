// Globals the app exposes in test mode (see apps/web/src/bootstrap.ts and the engine's testHooks).
// Typed loosely here so the e2e tests compile for both 3D and 2D projects.
import type { AppApi } from '@app/core';

interface TestObject3D {
  name: string;
  position: { x: number; y: number; z: number; clone(): TestVector };
  rotation: { x: number; y: number; z: number };
  castShadow?: boolean;
  isMesh?: boolean;
  traverse(fn: (o: TestObject3D) => void): void;
  getWorldPosition(target: TestVector): TestVector;
}

interface TestVector {
  x: number;
  y: number;
  z: number;
  project(camera: unknown): TestVector;
  toArray(): number[];
}

declare global {
  interface Window {
    app?: AppApi;
    __engine?: {
      scene: { getObjectByName(name: string): TestObject3D | undefined };
      camera: { position: TestVector };
      gl: { domElement: HTMLCanvasElement; shadowMap: { enabled: boolean } };
    };
  }
}

export {};

import { Logger, NodeIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, draco, meshopt, prune, resample, weld } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

export type MeshCompression = 'meshopt' | 'draco' | 'none';

export interface OptimizeOptions {
  mesh: MeshCompression;
}

export interface OptimizeStats {
  originalSize: number;
  size: number;
  compression: MeshCompression;
  meshes: number;
  materials: number;
  textures: number;
  animations: number;
  /** Size reduction in percent (0–100). */
  savedPercent: number;
  ms: number;
}

export class AssetError extends Error {}

/** 2 GB is the format limit; uploads are usually capped much lower by the server. */
const GLB_MAGIC = 0x46546c67; // "glTF"

/** Checks the GLB header without parsing the whole file. */
export function assertGlb(bytes: Uint8Array): void {
  if (bytes.byteLength < 20) throw new AssetError('File is too small to be a .glb model.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== GLB_MAGIC) throw new AssetError('Not a .glb file (missing glTF header).');
  if (view.getUint32(4, true) !== 2) throw new AssetError('Only glTF 2.0 .glb files are supported.');
  if (view.getUint32(8, true) > bytes.byteLength) throw new AssetError('The .glb file is truncated.');
}

let ioPromise: Promise<NodeIO> | null = null;

/** One shared reader/writer with every glTF extension and both compression codecs registered. */
function getIO(): Promise<NodeIO> {
  ioPromise ??= (async () => {
    await MeshoptEncoder.ready;
    await MeshoptDecoder.ready;
    return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
      'meshopt.encoder': MeshoptEncoder,
      'meshopt.decoder': MeshoptDecoder,
      'draco3d.encoder': await draco3d.createEncoderModule(),
      'draco3d.decoder': await draco3d.createDecoderModule(),
    });
  })();
  return ioPromise;
}

function count(doc: Document) {
  const root = doc.getRoot();
  return {
    meshes: root.listMeshes().length,
    materials: root.listMaterials().length,
    textures: root.listTextures().length,
    animations: root.listAnimations().length,
  };
}

/**
 * Cleans up and compresses a .glb: removes duplicates and unused data, welds vertices,
 * simplifies animation keyframes, then applies the chosen mesh compression.
 * Textures are left unchanged (KTX2 texture compression is planned).
 */
export async function optimizeGlb(input: Uint8Array, options: OptimizeOptions): Promise<{ output: Uint8Array; stats: OptimizeStats }> {
  assertGlb(input);
  const started = performance.now();
  const io = await getIO();
  let doc: Document;
  try {
    doc = await io.readBinary(input);
  } catch (err) {
    throw new AssetError(`Could not read the model: ${err instanceof Error ? err.message : String(err)}`);
  }
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));

  const transforms = [dedup(), weld(), resample(), prune()];
  if (options.mesh === 'meshopt') transforms.push(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  if (options.mesh === 'draco') transforms.push(draco());
  await doc.transform(...transforms);

  const output = await io.writeBinary(doc);
  const stats: OptimizeStats = {
    originalSize: input.byteLength,
    size: output.byteLength,
    compression: options.mesh,
    ...count(doc),
    savedPercent: Math.max(0, Math.round((1 - output.byteLength / input.byteLength) * 1000) / 10),
    ms: Math.round(performance.now() - started),
  };
  return { output, stats };
}

/** Reads a .glb and reports its contents (used to verify output in tests and the CLI). */
export async function inspectGlb(bytes: Uint8Array) {
  assertGlb(bytes);
  const doc = await (await getIO()).readBinary(bytes);
  return { ...count(doc), extensions: doc.getRoot().listExtensionsUsed().map((e) => e.extensionName) };
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

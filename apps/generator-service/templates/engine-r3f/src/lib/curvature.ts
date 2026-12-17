import { MeshDepthMaterial, RGBADepthPacking, ShaderChunk, Vector2, type Material, type Mesh, type Object3D, type WebGLProgramParametersWithUniforms } from 'three';

/**
 * "Small planet" curvature: every vertex drops by k * (distance from the focus point)², so the ground bends
 * away from wherever the camera is looking. It is done in the vertex shader, so geometry, picking data and
 * simulation logic stay flat; only what you see is curved.
 */
export interface Curvature {
  readonly amount: number;
  readonly uniforms: { uCurvature: { value: number }; uCurveCenter: { value: Vector2 } };
  /** Material that renders shadows with the same curvature (used as mesh.customDepthMaterial). */
  readonly depthMaterial: MeshDepthMaterial;
}

const PATCHED = new WeakSet<Material>();

export function createCurvature(amount: number): Curvature {
  const uniforms = { uCurvature: { value: amount }, uCurveCenter: { value: new Vector2() } };
  const depthMaterial = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  const c = { amount, uniforms, depthMaterial };
  curveMaterial(depthMaterial, c);
  return c;
}

/** Vertical drop at a world position (negative), matching what the shader does. Use it to pick and place things. */
export function curveDrop(x: number, z: number, c: Pick<Curvature, 'uniforms'>): number {
  const dx = x - c.uniforms.uCurveCenter.value.x;
  const dz = z - c.uniforms.uCurveCenter.value.y;
  return -(dx * dx + dz * dz) * c.uniforms.uCurvature.value;
}

const HEADER = 'uniform float uCurvature;\nuniform vec2 uCurveCenter;\nfloat curveDrop(vec2 p) { vec2 d = p - uCurveCenter; return -dot(d, d) * uCurvature; }\n';

const PROJECT = `
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
vec4 curvedWorld = modelMatrix * mvPosition;
curvedWorld.y += curveDrop( curvedWorld.xz );
mvPosition = viewMatrix * curvedWorld;
gl_Position = projectionMatrix * mvPosition;
`;

/** World position used for shadow lookups gets the same drop, so shadows land where the curved surface is. */
const WORLDPOS = ShaderChunk.worldpos_vertex.replace(/#endif\s*$/, '  worldPosition.y += curveDrop( worldPosition.xz );\n#endif\n');

/** Adds curvature to a material (idempotent; keeps any onBeforeCompile it already had). */
export function curveMaterial<M extends Material>(material: M, c: Pick<Curvature, 'uniforms'>): M {
  if (PATCHED.has(material)) return material;
  PATCHED.add(material);
  const previous = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    previous(shader, renderer);
    shader.uniforms.uCurvature = c.uniforms.uCurvature;
    shader.uniforms.uCurveCenter = c.uniforms.uCurveCenter;
    shader.vertexShader = HEADER + shader.vertexShader.replace('#include <project_vertex>', PROJECT).replace('#include <worldpos_vertex>', WORLDPOS);
  };
  const previousKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${previousKey()}|curved`;
  material.needsUpdate = true;
  return material;
}

/** Curves every mesh under `root`, including its shadow. */
export function applyCurvature(root: Object3D, c: Curvature): void {
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of materials) curveMaterial(m, c);
    mesh.customDepthMaterial = c.depthMaterial;
  });
}

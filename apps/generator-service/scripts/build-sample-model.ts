/**
 * Builds templates/web/public/models/sample-truck.glb — the sample model every generated project
 * ships with. Generated in code so it has no licence restrictions and stays small.
 *
 * Contents: multiple meshes and nodes, PBR materials (paint, metal, glass, rubber, emissive lights),
 * a generated texture with UVs, and a looping wheel animation — enough to exercise loading,
 * lighting, shadows, textures, animation and the compression pipeline.
 *
 * Run: npm run build:sample-model -w @web3d/generator-service
 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { Document, NodeIO, type Material, type Node, type Primitive, type Texture } from '@gltf-transform/core';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, '..', 'templates', 'web', 'public', 'models', 'sample-truck.glb');

// ---------- PNG encoding (no image libraries needed) ----------
function png(width: number, height: number, pixel: (x: number, y: number) => [number, number, number]): Uint8Array {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixel(x, y);
      const o = y * (width * 3 + 1) + 1 + x * 3;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', ihdr),
      chunk('IDAT', deflateSync(raw, { level: 9 })),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

/** Corrugated cargo-box panels with a horizontal band and a little grime toward the bottom. */
function cargoTexture(): Uint8Array {
  const S = 256;
  return png(S, S, (x, y) => {
    const rib = 0.5 + 0.5 * Math.cos((x / S) * Math.PI * 2 * 18); // vertical corrugation
    let v = 214 + rib * 22;
    if (y > 150 && y < 172) return [47, 91, 234]; // band
    if (y > 146 && y < 150) v = 120;
    const grime = Math.max(0, (y - 200) / 56) * 40;
    v -= grime;
    const n = ((x * 73856093) ^ (y * 19349663)) & 7; // tiny noise
    v += n - 3;
    const c = Math.max(0, Math.min(255, Math.round(v)));
    return [c, Math.min(255, c + 3), Math.min(255, c + 6)];
  });
}

// ---------- Geometry ----------
interface Geo {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

function box(w: number, h: number, d: number): Geo {
  const g: Geo = { positions: [], normals: [], uvs: [], indices: [] };
  const hw = w / 2, hh = h / 2, hd = d / 2;
  // [normal, u-axis, v-axis]
  const faces: [number[], number[], number[]][] = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  for (const [n, u, v] of faces) {
    const base = g.positions.length / 3;
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      g.positions.push(
        (n[0]! + u[0]! * su + v[0]! * sv) * hw,
        (n[1]! + u[1]! * su + v[1]! * sv) * hh,
        (n[2]! + u[2]! * su + v[2]! * sv) * hd,
      );
      g.normals.push(n[0]!, n[1]!, n[2]!);
      g.uvs.push((su + 1) / 2, 1 - (sv + 1) / 2);
    }
    g.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return g;
}

/** Cylinder along the X axis (wheels and hubs). */
function cylinderX(radius: number, width: number, segments = 32): Geo {
  const g: Geo = { positions: [], normals: [], uvs: [], indices: [] };
  const hw = width / 2;
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const y = Math.cos(a), z = Math.sin(a);
    g.positions.push(-hw, y * radius, z * radius, hw, y * radius, z * radius);
    g.normals.push(0, y, z, 0, y, z);
    g.uvs.push(i / segments, 0, i / segments, 1);
  }
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    g.indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  for (const side of [-1, 1]) {
    const center = g.positions.length / 3;
    g.positions.push(side * hw, 0, 0);
    g.normals.push(side, 0, 0);
    g.uvs.push(0.5, 0.5);
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      g.positions.push(side * hw, Math.cos(a) * radius, Math.sin(a) * radius);
      g.normals.push(side, 0, 0);
      g.uvs.push(0.5 + Math.cos(a) / 2, 0.5 + Math.sin(a) / 2);
    }
    for (let i = 0; i < segments; i++) {
      if (side > 0) g.indices.push(center, center + 1 + i, center + 2 + i);
      else g.indices.push(center, center + 2 + i, center + 1 + i);
    }
  }
  return g;
}

// ---------- Document ----------
const doc = new Document();
doc.createScene('Scene');
const buffer = doc.createBuffer();
const scene = doc.getRoot().listScenes()[0]!;

function primitive(geo: Geo, material: Material): Primitive {
  const acc = (type: 'VEC3' | 'VEC2' | 'SCALAR', arr: number[], idx = false) =>
    doc.createAccessor().setType(type).setArray(idx ? new Uint16Array(arr) : new Float32Array(arr)).setBuffer(buffer);
  return doc
    .createPrimitive()
    .setAttribute('POSITION', acc('VEC3', geo.positions))
    .setAttribute('NORMAL', acc('VEC3', geo.normals))
    .setAttribute('TEXCOORD_0', acc('VEC2', geo.uvs))
    .setIndices(acc('SCALAR', geo.indices, true))
    .setMaterial(material);
}

function part(name: string, geo: Geo, material: Material, t: [number, number, number], parent: Node): Node {
  const node = doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive(geo, material))).setTranslation(t);
  parent.addChild(node);
  return node;
}

const mat = (name: string, color: [number, number, number], metal: number, rough: number, texture?: Texture) => {
  const m = doc.createMaterial(name).setBaseColorFactor([...color, 1]).setMetallicFactor(metal).setRoughnessFactor(rough);
  if (texture) m.setBaseColorTexture(texture);
  return m;
};

const cargoTex = doc.createTexture('cargo-panels').setImage(cargoTexture()).setMimeType('image/png');

const paint = mat('Paint', [0.08, 0.2, 0.75], 0.35, 0.32);
const metal = mat('Metal', [0.55, 0.57, 0.6], 0.9, 0.35);
const darkMetal = mat('Chassis', [0.08, 0.09, 0.1], 0.6, 0.55);
const glass = mat('Glass', [0.02, 0.03, 0.05], 0.9, 0.06);
const rubber = mat('Rubber', [0.03, 0.03, 0.03], 0, 0.85);
const cargo = mat('Cargo', [1, 1, 1], 0.2, 0.6, cargoTex);
const lights = mat('Headlight', [1, 0.95, 0.8], 0, 0.2).setEmissiveFactor([1, 0.92, 0.7]);
const tail = mat('Taillight', [0.6, 0.02, 0.02], 0, 0.3).setEmissiveFactor([0.9, 0.05, 0.03]);

// Root sits on the ground (y = 0); truck faces +Z.
const root = doc.createNode('SampleTruck');
scene.addChild(root);

const wheelR = 0.48;
part('Chassis', box(1.7, 0.28, 5.6), darkMetal, [0, wheelR + 0.05, 0], root);
part('Cab', box(2.1, 1.5, 1.7), paint, [0, wheelR + 0.95, 1.85], root);
part('CabRoof', box(2.0, 0.18, 1.2), paint, [0, wheelR + 1.79, 1.7], root);
part('Windshield', box(1.86, 0.62, 0.06), glass, [0, wheelR + 1.28, 2.72], root);
part('SideWindowL', box(0.04, 0.5, 0.8), glass, [1.06, wheelR + 1.3, 1.95], root);
part('SideWindowR', box(0.04, 0.5, 0.8), glass, [-1.06, wheelR + 1.3, 1.95], root);
part('Bumper', box(2.2, 0.26, 0.2), metal, [0, wheelR + 0.22, 2.78], root);
part('Grille', box(1.4, 0.4, 0.04), darkMetal, [0, wheelR + 0.62, 2.72], root);
part('HeadlightL', box(0.36, 0.18, 0.05), lights, [0.78, wheelR + 0.62, 2.73], root);
part('HeadlightR', box(0.36, 0.18, 0.05), lights, [-0.78, wheelR + 0.62, 2.73], root);
part('Cargo', box(2.2, 2.3, 3.7), cargo, [0, wheelR + 1.35, -0.95], root);
part('TaillightL', box(0.2, 0.3, 0.05), tail, [0.92, wheelR + 0.45, -2.82], root);
part('TaillightR', box(0.2, 0.3, 0.05), tail, [-0.92, wheelR + 0.45, -2.82], root);
part('Exhaust', cylinderX(0.07, 1.4, 16), metal, [1.12, wheelR + 1.4, 0.95], root).setRotation([0, 0, Math.SQRT1_2, Math.SQRT1_2]);

// Wheels: separate nodes so they can spin.
const wheels: Node[] = [];
for (const [name, x, z] of [
  ['WheelFL', 0.95, 1.9], ['WheelFR', -0.95, 1.9],
  ['WheelRL1', 0.95, -0.6], ['WheelRR1', -0.95, -0.6],
  ['WheelRL2', 0.95, -1.75], ['WheelRR2', -0.95, -1.75],
] as const) {
  const wheel = part(name, cylinderX(wheelR, 0.36), rubber, [x, wheelR, z], root);
  part(`${name}Hub`, cylinderX(0.24, 0.38, 20), metal, [0, 0, 0], wheel);
  wheels.push(wheel);
}

// Looping wheel spin (one full turn over 1.5 s).
const steps = 9;
const times = Array.from({ length: steps }, (_, i) => (i / (steps - 1)) * 1.5);
const quats: number[] = [];
for (let i = 0; i < steps; i++) {
  const a = (i / (steps - 1)) * Math.PI * 2;
  quats.push(Math.sin(a / 2), 0, 0, Math.cos(a / 2)); // rotation about X
}
const input = doc.createAccessor().setType('SCALAR').setArray(new Float32Array(times)).setBuffer(buffer);
const output = doc.createAccessor().setType('VEC4').setArray(new Float32Array(quats)).setBuffer(buffer);
const anim = doc.createAnimation('WheelSpin');
for (const w of wheels) {
  const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation('LINEAR');
  anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(w).setTargetPath('rotation').setSampler(sampler));
}

const glb = await new NodeIO().writeBinary(doc);
await writeFile(OUT, glb);
console.log(`Wrote ${OUT} (${(glb.byteLength / 1024).toFixed(1)} KB)`);

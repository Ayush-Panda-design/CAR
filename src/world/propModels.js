import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createNoise } from './proceduralTextures.js';

/**
 * Geometry for every repeated prop. Models stand on y = 0. For props placed along a road or
 * wall, local +Z points towards the road. Colours and glow are stored per vertex, so all of
 * them share one material.
 */

const GREEN = 0x2f4a3b;
const IRON = 0x2b2f33;
const STEEL = 0x8b9196;

/** Merges parts of the form { geometry, color, glow: [night, day], at, rotate, scale }. */
function combine(parts) {
  const color = new THREE.Color();
  return mergeGeometries(parts.map(({ geometry, color: hex, glow = [0, 0], at = [0, 0, 0], rotate = [0, 0, 0], scale = [1, 1, 1] }) => {
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    part.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotate)), new THREE.Vector3(...scale),
    ));
    const count = part.attributes.position.count;
    color.set(hex);
    const colors = new Float32Array(count * 3);
    const glows = new Float32Array(count * 2);
    for (let i = 0; i < count; i += 1) {
      colors.set([color.r, color.g, color.b], i * 3);
      glows.set(glow, i * 2);
    }
    part.deleteAttribute('uv');
    part.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    part.setAttribute('aGlow', new THREE.BufferAttribute(glows, 2));
    return part;
  }));
}

const box = (width, height, depth, at, color, extra = {}) => ({
  geometry: new THREE.BoxGeometry(width, height, depth), at, color, ...extra,
});
const cylinder = (top, bottom, height, segments, at, color, extra = {}) => ({
  geometry: new THREE.CylinderGeometry(top, bottom, height, segments), at, color, ...extra,
});

const models = {
  lamp: () => combine([
    cylinder(0.16, 0.22, 0.9, 6, [0, 0.45, 0], IRON),
    cylinder(0.065, 0.11, 8, 6, [0, 4.8, 0], STEEL),
    box(0.09, 0.09, 1.5, [0, 8.95, 0.62], STEEL, { rotate: [-0.25, 0, 0] }),
    box(0.08, 0.08, 1.3, [0, 9.14, 1.9], STEEL),
    box(0.32, 0.16, 0.85, [0, 9.12, 2.7], STEEL),
    box(0.24, 0.07, 0.62, [0, 9.01, 2.72], 0xffcf8f, { glow: [7, 0.05] }),
  ]),
  parkLamp: () => combine([
    cylinder(0.12, 0.2, 0.7, 6, [0, 0.35, 0], IRON),
    cylinder(0.05, 0.08, 2.8, 6, [0, 2, 0], IRON),
    cylinder(0.2, 0.12, 0.45, 6, [0, 3.6, 0], 0xffd9a0, { glow: [5, 0.1] }),
    cylinder(0.02, 0.26, 0.25, 6, [0, 3.95, 0], IRON),
  ]),
  trafficLightGo: () => trafficLight(2),
  trafficLightStop: () => trafficLight(0),
  hydrant: () => combine([
    cylinder(0.13, 0.17, 0.5, 8, [0, 0.27, 0], 0x5a5f64),
    cylinder(0.2, 0.2, 0.06, 8, [0, 0.03, 0], 0x3c4044),
    cylinder(0.05, 0.14, 0.18, 8, [0, 0.6, 0], 0xa9332a),
    box(0.44, 0.12, 0.12, [0, 0.4, 0], 0xa9332a),
    box(0.13, 0.13, 0.34, [0, 0.38, 0.08], 0xa9332a),
  ]),
  trashCan: () => combine([
    cylinder(0.33, 0.27, 0.86, 9, [0, 0.43, 0], GREEN),
    cylinder(0.35, 0.35, 0.05, 9, [0, 0.87, 0], 0x4a6a57),
    cylinder(0.27, 0.27, 0.04, 9, [0, 0.89, 0], 0x15181a),
  ]),
  bench: () => combine([
    ...[-0.75, 0.75].map((x) => box(0.08, 0.46, 0.5, [x, 0.23, 0], IRON)),
    ...[-0.16, 0, 0.16].map((z) => box(1.9, 0.05, 0.13, [0, 0.47, z + 0.04], 0x8a5a35)),
    ...[0.62, 0.78].map((y) => box(1.9, 0.12, 0.05, [0, y, -0.22], 0x8a5a35, { rotate: [-0.18, 0, 0] })),
  ]),
  newsstand: () => combine([
    box(3.4, 2.4, 1.6, [0, 1.2, -0.15], GREEN),
    box(3.7, 0.12, 2.3, [0, 2.46, 0.1], 0x24382d),
    box(3, 1.05, 0.05, [0, 1.65, 0.66], 0xffe2b0, { glow: [1.5, 0.25] }),
    ...[-1.2, -0.6, 0, 0.6, 1.2].map((x, i) => box(0.5, 0.62, 0.06, [x, 0.68, 0.69], [0xc94f3d, 0xe3b23c, 0x3d7fc9, 0xe8e2d4, 0x5aa469][i])),
    box(3, 0.08, 0.5, [0, 1.06, 0.85], 0x3a5a48),
    ...[-0.9, 0, 0.9].map((x) => box(0.6, 0.45, 0.05, [x, 1.75, 0.7], [0xd96d4f, 0x77a7d6, 0xf0d35f][(x + 0.9) / 0.9 | 0])),
  ]),
  subway: () => combine([
    // Dark steps on the paving read as a stairwell going down.
    box(4.6, 0.02, 1.5, [0, 0.02, 0], 0x050607),
    ...Array.from({ length: 6 }, (_, i) => box(0.12, 0.02, 1.5, [2 - i * 0.42, 0.035, 0], [0x8a8a86, 0x6c6c69, 0x4f4f4d, 0x353534, 0x222222, 0x151515][i])),
    ...[-0.8, 0.8].flatMap((z) => [
      box(4.8, 0.09, 0.09, [0, 1.12, z], GREEN),
      box(4.8, 0.55, 0.05, [0, 0.4, z], GREEN),
      ...[-2.35, -1.2, 0, 1.2, 2.35].map((x) => box(0.09, 1.15, 0.09, [x, 0.57, z], GREEN)),
      cylinder(0.06, 0.08, 2.6, 6, [2.4, 1.3, z], GREEN),
      { geometry: new THREE.IcosahedronGeometry(0.24, 1), at: [2.4, 2.8, z], color: 0x43c46a, glow: [2.6, 0.3] },
    ]),
    box(0.09, 1.15, 1.6, [-2.4, 0.57, 0], GREEN),
    box(0.12, 0.42, 1.6, [2.4, 2.25, 0], 0x15181b),
    box(0.13, 0.06, 1.6, [2.4, 2.38, 0], 0xf4f4f0, { glow: [0.8, 0] }),
  ]),
  /** One bay and one storey of scaffolding, stacked and repeated along a facade. */
  scaffold: () => combine([
    ...[-1.3, 1.3].flatMap((x) => [0.15, 1.35].map((z) => box(0.07, 3, 0.07, [x, 1.5, z], 0x9aa0a3))),
    box(2.7, 0.08, 1.3, [0, 2.95, 0.75], 0x8c6a45),
    box(2.7, 0.55, 0.05, [0, 3.2, 1.4], 0x2f5d49),
    box(2.7, 0.05, 0.05, [0, 1.1, 1.38], 0x9aa0a3),
    box(3.7, 0.05, 0.05, [0, 1.5, 1.38], 0x9aa0a3, { rotate: [0, 0, 0.82] }),
  ]),
  treePit: () => combine([
    box(1.6, 0.05, 1.2, [0, 0.02, 0], 0x3a2c20),
    ...[-0.6, 0.6].map((z) => box(1.6, 0.05, 0.04, [0, 0.38, z], IRON)),
    ...[-0.8, 0.8].flatMap((x) => [-0.6, 0.6].map((z) => box(0.04, 0.4, 0.04, [x, 0.2, z], IRON))),
  ]),
  stoop: () => combine([
    ...Array.from({ length: 7 }, (_, i) => box(1.5, 0.18 * (7 - i), 0.29, [0, 0.09 * (7 - i), 0.6 + i * 0.25], 0xd9cfc4)),
    box(1.5, 1.26, 0.6, [0, 0.63, 0.25], 0xd9cfc4),
    ...[-0.86, 0.86].flatMap((x) => [
      box(0.2, 1.3, 0.6, [x, 0.65, 0.3], 0xc9bdb0),
      box(0.05, 0.06, 2.25, [x, 1.62, 1.35], IRON, { rotate: [0.62, 0, 0] }),
      box(0.12, 1.1, 0.12, [x, 0.55, 2.25], IRON),
      box(0.05, 1, 0.05, [x, 1.7, 0.5], IRON),
    ]),
    box(1.75, 3.1, 0.24, [0, 2.75, 0.1], 0xe9e0d6),
    box(1.15, 2.35, 0.1, [0, 2.4, 0.2], 0x3b2418),
    box(1.15, 0.36, 0.1, [0, 3.76, 0.2], 0xffd9a0, { glow: [2, 0.05] }),
    box(2.1, 0.22, 0.5, [0, 4.35, 0.24], 0xf0e8de),
  ]),
  /** One landing with railings and the ladder to the next floor. */
  fireEscape: () => combine([
    box(4, 0.07, 1.05, [0, 0.03, 0.55], IRON),
    ...[0.5, 0.95].map((y) => box(4, 0.045, 0.045, [0, y, 1.06], IRON)),
    ...[-2, 2].flatMap((x) => [0.5, 0.95].map((y) => box(0.045, 0.045, 1.05, [x, y, 0.55], IRON))),
    ...[-2, -1.33, -0.67, 0, 0.67, 1.33, 2].map((x) => box(0.04, 0.95, 0.04, [x, 0.47, 1.06], IRON)),
    ...[0.3, 0.75].map((z) => box(4.1, 0.09, 0.04, [0.1, 1.68, z], IRON, { rotate: [0, 0, 0.94] })),
    ...[0.15, 0.32, 0.49, 0.66, 0.83].map((t) => box(0.2, 0.03, 0.45, [-1.1 + 2.4 * t, 0.02 + 3.3 * t, 0.53], IRON)),
  ]),
  waterTower: () => combine([
    ...[-1.1, 1.1].flatMap((x) => [-1.1, 1.1].map((z) => box(0.2, 2.6, 0.2, [x, 1.3, z], 0x4a4f53))),
    ...[-1.1, 1.1].map((z) => box(2.4, 0.12, 0.12, [0, 1.4, z], 0x4a4f53)),
    box(3.1, 0.2, 3.1, [0, 2.65, 0], 0x5b4a3a),
    cylinder(1.65, 1.72, 3.4, 12, [0, 4.4, 0], 0x7b5638),
    ...[3.2, 4.4, 5.6].map((y) => cylinder(1.72, 1.74, 0.08, 12, [0, y, 0], 0x3f3a35)),
    cylinder(0.05, 1.95, 1.3, 12, [0, 6.75, 0], 0x54493f),
  ]),
  acUnit: () => combine([
    box(2.6, 1.25, 1.8, [0, 0.75, 0], 0xb4b8b8),
    box(2.4, 0.12, 1.6, [0, 0.06, 0], 0x55595c),
    ...[-0.65, 0.65].map((x) => cylinder(0.48, 0.48, 0.14, 10, [x, 1.42, 0], 0x33383b)),
    box(0.5, 0.5, 2.2, [1.7, 0.45, 0.8], 0x9da2a3),
  ]),
  antenna: () => combine([
    cylinder(0.05, 0.28, 12, 5, [0, 6, 0], 0xb9bec2),
    ...[4, 6.5, 9].map((y) => box(1.6 - y * 0.12, 0.08, 0.08, [0, y, 0], 0xb9bec2)),
    box(0.4, 0.4, 0.4, [0, 12.1, 0], 0xff3426, { glow: [6, 0.4] }),
  ]),
  railing: () => combine([
    ...[0.45, 0.8, 1.1].map((y) => box(4, 0.055, 0.055, [0, y, 0], 0x39474a)),
    ...[-2, -1, 0, 1].map((x) => box(0.07, 1.12, 0.07, [x, 0.56, 0], 0x39474a)),
  ]),
  parkWall: () => combine([
    box(4.02, 0.85, 0.42, [0, 0.42, 0], 0x8b857a),
    box(4.04, 0.14, 0.56, [0, 0.92, 0], 0xa39c90),
  ]),
  rock: () => {
    const geometry = new THREE.IcosahedronGeometry(1, 1);
    displace(geometry, 0.3, 5);
    geometry.computeVertexNormals();
    return combine([{ geometry, color: 0x7d7a73 }]);
  },
  lampPool: () => new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2),
  treeNear: () => tree([
    { at: [0, 5.3, 0], size: [2.3, 1.9, 2.3] }, { at: [1.35, 4.5, 0.6], size: [1.6, 1.3, 1.5] },
    { at: [-1.2, 4.7, 0.85], size: [1.65, 1.35, 1.55] }, { at: [-0.35, 4.4, -1.45], size: [1.7, 1.3, 1.45] },
    { at: [0.3, 6.6, -0.1], size: [1.5, 1.2, 1.5] },
  ], 1, 6),
  treeFar: () => tree([
    { at: [0, 5, 0], size: [2.7, 1.95, 2.6] }, { at: [0.2, 6.5, 0], size: [1.7, 1.4, 1.7] },
  ], 0, 3),
};

export function createPropGeometries() {
  return Object.fromEntries(Object.entries(models).map(([name, create]) => [name, create()]));
}

/** Pole at the right-hand curb with an arm reaching over the road. Heads face local +Z. */
function trafficLight(litLens) {
  const lens = [0xff3324, 0xffb32a, 0x35e08a];
  const head = (x, y) => [
    box(0.42, 1.2, 0.34, [x, y, 0.12], 0xd6a01c),
    box(0.5, 0.05, 0.42, [x, y + 0.62, 0.14], 0xb98715),
    ...lens.map((color, i) => box(0.24, 0.24, 0.05, [x, y + 0.38 - i * 0.38, 0.31], i === litLens ? color : 0x1c1a14, {
      glow: i === litLens ? [2.6, 1.1] : [0, 0],
    })),
  ];
  return combine([
    cylinder(0.17, 0.2, 0.6, 6, [0, 0.3, 0], IRON),
    cylinder(0.08, 0.11, 6.4, 6, [0, 3.2, 0], STEEL),
    box(5, 0.1, 0.1, [-2.45, 6.1, 0], STEEL),
    ...head(-4.7, 5.6),
    ...head(-0.32, 3.4),
    box(0.95, 0.24, 0.04, [0.45, 5.4, 0], 0x1f6b43), // street sign plate
  ]);
}

function displace(geometry, amount, seed) {
  const noise = createNoise(32, 8, 2, seed);
  const { position } = geometry.attributes;
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 1) {
    point.fromBufferAttribute(position, i);
    const u = Math.floor((Math.atan2(point.z, point.x) / Math.PI + 1) * 15.9) & 31;
    const v = Math.floor((point.y + 1) * 15.9) & 31;
    point.multiplyScalar(1 + (noise[v * 32 + u] - 0.5) * 2 * amount);
    position.setXYZ(i, point.x, point.y, point.z);
  }
}

/** Crown of rounded clumps, shaded darker underneath so it reads as volume. */
function tree(clumps, subdivisions, trunkSides) {
  const parts = [
    { geometry: new THREE.CylinderGeometry(0.13, 0.25, 4.6, trunkSides), at: [0, 2.3, 0], color: 0x6f5a48 },
  ];
  const crown = clumps.map(({ at, size }, index) => {
    const geometry = mergeVertices(new THREE.IcosahedronGeometry(1, subdivisions).deleteAttribute('normal').deleteAttribute('uv'));
    displace(geometry, 0.2, index + 1);
    geometry.scale(...size);
    geometry.translate(...at);
    return geometry;
  });
  const trunk = combine(parts);
  const pieces = crown.map((geometry, index) => {
    const { position } = geometry.attributes;
    const count = position.count;
    const normals = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const center = new THREE.Vector3(...clumps[index].at);
    const point = new THREE.Vector3();
    const normal = new THREE.Vector3();
    for (let i = 0; i < count; i += 1) {
      point.fromBufferAttribute(position, i);
      // Normals point away from the middle of the crown, which lights it as one soft shape.
      normal.copy(point).sub(center).normalize().multiplyScalar(0.6);
      normal.add(new THREE.Vector3(point.x, point.y - 4.4, point.z).normalize().multiplyScalar(0.6)).normalize();
      normals.set(normal.toArray(), i * 3);
      const shade = 0.42 + 0.62 * THREE.MathUtils.smoothstep(point.y, 3.2, 7.4) + 0.1 * normal.y;
      colors.set([shade, shade, shade * 0.95], i * 3);
    }
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    return geometry.toNonIndexed();
  });
  return mergeVertices(mergeGeometries([trunk, ...pieces]));
}

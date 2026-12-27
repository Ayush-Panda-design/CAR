import * as THREE from 'three';

/** Parts that bend. Glass cracks instead, and the cabin fittings stay put. */
const SOLID = new Set(['paint', 'trim', 'chrome', 'plate', 'headlight', 'taillight', 'reverseLight', 'indicatorLeft', 'indicatorRight']);
const CRACK_WIDTH = 512;
const CRACK_HEIGHT = 256;

/**
 * Dents in the body and cracks in the windshield. Geometry is edited only when the car is
 * hit. Points and directions are given in the model's own coordinates.
 */
export class Damage {
  constructor() {
    this.value = 0; // 0 is undamaged, 1 is wrecked
    this.model = null;
  }

  attach(model) {
    this.model = model;
    this.cracked = false;
  }

  add(amount) {
    this.value = Math.min(1, this.value + amount);
  }

  /** Pushes the body inwards around a point. */
  dent(point, direction, depth, radius, maxDepth) {
    const vertex = new THREE.Vector3();
    for (const mesh of this.model.body.children) {
      if (!mesh.isMesh || !SOLID.has(mesh.name)) continue;
      const { position, normal } = mesh.geometry.attributes;
      mesh.userData.original ??= position.array.slice();
      mesh.userData.originalNormals ??= normal.array.slice();
      const original = mesh.userData.original;
      const moved = new Set();

      for (let i = 0; i < position.count; i += 1) {
        vertex.fromBufferAttribute(position, i);
        const distance = vertex.distanceTo(point);
        if (distance >= radius) continue;
        // The unevenness depends only on the place, so shared corners stay together.
        const crumple = 0.55 + 0.9 * hash(vertex.x, vertex.y, vertex.z);
        const push = depth * (1 - distance / radius) ** 2 * crumple;
        vertex.addScaledVector(direction, push);
        const dx = vertex.x - original[i * 3];
        const dy = vertex.y - original[i * 3 + 1];
        const dz = vertex.z - original[i * 3 + 2];
        const total = Math.hypot(dx, dy, dz);
        if (total > maxDepth) {
          const keep = maxDepth / total;
          vertex.set(original[i * 3] + dx * keep, original[i * 3 + 1] + dy * keep, original[i * 3 + 2] + dz * keep);
        }
        position.setXYZ(i, vertex.x, vertex.y, vertex.z);
        moved.add(Math.floor(i / 3));
      }
      if (moved.size === 0) continue;
      flattenNormals(position, normal, moved);
      position.needsUpdate = true;
      normal.needsUpdate = true;
      mesh.geometry.computeBoundingSphere();
    }
  }

  /** Adds a star of cracks to the windshield. */
  crack() {
    const crack = this.model.crackLayer;
    if (!crack) return;
    const context = crack.canvas.getContext('2d');
    if (!this.cracked) context.clearRect(0, 0, CRACK_WIDTH, CRACK_HEIGHT);
    drawCrack(context, CRACK_WIDTH * (0.2 + Math.random() * 0.6), CRACK_HEIGHT * (0.25 + Math.random() * 0.5));
    crack.texture.needsUpdate = true;
    crack.mesh.visible = true;
    this.cracked = true;
  }

  repair() {
    this.value = 0;
    this.cracked = false;
    if (this.model.crackLayer) this.model.crackLayer.mesh.visible = false;
    for (const mesh of this.model.body.children) {
      const { original, originalNormals } = mesh.userData;
      if (!original) continue;
      const { position, normal } = mesh.geometry.attributes;
      position.array.set(original);
      normal.array.set(originalNormals);
      position.needsUpdate = true;
      normal.needsUpdate = true;
    }
  }
}

/** A windshield-shaped layer that the cracks are drawn on. Hidden until the first crack. */
export function createCrackLayer(corners) {
  const canvas = document.createElement('canvas');
  canvas.width = CRACK_WIDTH;
  canvas.height = CRACK_HEIGHT;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const [bottomLeft, bottomRight, topRight, topLeft] = corners.map((corner) => new THREE.Vector3(...corner));
  const outward = bottomRight.clone().sub(bottomLeft).cross(topLeft.clone().sub(bottomLeft)).normalize();
  if (outward.y < 0) outward.negate();
  const points = [bottomLeft, bottomRight, topRight, bottomLeft, topRight, topLeft];
  const uvs = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(
    points.flatMap((point) => point.clone().addScaledVector(outward, 0.006).toArray()), 3,
  ));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    map: texture, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.18,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.3,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'cracks';
  mesh.visible = false;
  mesh.renderOrder = 1;
  return { canvas, texture, material, mesh };
}

function drawCrack(context, x, y) {
  context.strokeStyle = 'rgba(236, 244, 250, 0.92)';
  context.lineCap = 'round';
  const rays = 13 + Math.floor(Math.random() * 6);
  const ends = [];
  for (let i = 0; i < rays; i += 1) {
    let angle = (i / rays) * Math.PI * 2 + Math.random() * 0.3;
    let px = x;
    let py = y;
    const length = 60 + Math.random() * 190;
    context.lineWidth = 2.4;
    context.beginPath();
    context.moveTo(px, py);
    for (let travelled = 0; travelled < length; travelled += 22) {
      angle += (Math.random() - 0.5) * 0.45;
      px += Math.cos(angle) * 22;
      py += Math.sin(angle) * 22;
      context.lineTo(px, py);
      if (travelled === 22 || travelled === 66) ends.push([px, py]);
    }
    context.stroke();
  }
  // Short links between the rays make the spider web.
  context.lineWidth = 1.2;
  context.beginPath();
  for (let i = 0; i < ends.length; i += 1) {
    const [ax, ay] = ends[i];
    const [bx, by] = ends[(i + 2) % ends.length];
    if (Math.hypot(bx - ax, by - ay) > 90) continue;
    context.moveTo(ax, ay);
    context.lineTo(bx, by);
  }
  context.stroke();
  const glow = context.createRadialGradient(x, y, 0, x, y, 24);
  glow.addColorStop(0, 'rgba(245, 250, 255, 0.95)');
  glow.addColorStop(1, 'rgba(245, 250, 255, 0)');
  context.fillStyle = glow;
  context.fillRect(x - 24, y - 24, 48, 48);
}

function flattenNormals(position, normal, triangles) {
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (const triangle of triangles) {
    const i = triangle * 3;
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1).sub(a);
    c.fromBufferAttribute(position, i + 2).sub(a);
    b.cross(c).normalize();
    for (let k = 0; k < 3; k += 1) normal.setXYZ(i + k, b.x, b.y, b.z);
  }
}

function hash(x, y, z) {
  const value = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return value - Math.floor(value);
}

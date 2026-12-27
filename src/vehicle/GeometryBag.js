import * as THREE from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

/** Collects pieces of a model by material, then merges each material into one mesh. */
export class GeometryBag {
  constructor() {
    this.parts = new Map();
  }

  add(key, geometry) {
    const piece = geometry.index ? geometry.toNonIndexed() : geometry;
    if (piece !== geometry) geometry.dispose();
    if (!piece.attributes.normal) piece.computeVertexNormals();
    if (!piece.attributes.uv) {
      piece.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(piece.attributes.position.count * 2), 2));
    }
    if (!this.parts.has(key)) this.parts.set(key, []);
    this.parts.get(key).push(piece);
  }

  box(key, width, height, depth, x, y, z) {
    this.add(key, new THREE.BoxGeometry(width, height, depth).translate(x, y, z));
  }

  /** Square bar from one point to another. */
  beam(key, from, to, thickness) {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const geometry = new THREE.BoxGeometry(thickness, thickness, a.distanceTo(b));
    const matrix = new THREE.Matrix4().lookAt(a, b, THREE.Object3D.DEFAULT_UP);
    matrix.setPosition(a.add(b).multiplyScalar(0.5));
    this.add(key, geometry.applyMatrix4(matrix));
  }

  /** Flat convex polygon. It faces whichever side `outward` points to. */
  face(key, points, outward) {
    const [a, b, c] = points.map((point) => new THREE.Vector3(...point));
    const normal = b.sub(a).cross(c.sub(a));
    const ordered = normal.dot(new THREE.Vector3(...outward)) < 0 ? [...points].reverse() : points;
    const positions = [];
    for (let i = 1; i < ordered.length - 1; i += 1) positions.push(...ordered[0], ...ordered[i], ...ordered[i + 1]);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    this.add(key, geometry);
  }

  /**
   * materials: { key: material }. creased: keys shaded smoothly except across sharp edges.
   * tessellated: { key: longest edge in m }, for parts that are split into smaller triangles.
   */
  build(materials, { creased = [], tessellated = {} } = {}) {
    const meshes = [];
    for (const [key, pieces] of this.parts) {
      let geometry = mergeGeometries(pieces);
      for (const piece of pieces) piece.dispose();
      if (tessellated[key]) geometry = new TessellateModifier(tessellated[key], 8).modify(geometry);
      if (creased.includes(key)) geometry = toCreasedNormals(geometry, Math.PI / 4.5);
      const mesh = new THREE.Mesh(geometry, materials[key]);
      mesh.name = key;
      meshes.push(mesh);
    }
    this.parts.clear();
    return meshes;
  }
}

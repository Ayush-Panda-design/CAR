import * as THREE from 'three';
import { bounds } from '../core/utils/polygon.js';
import { createBuildingGeometry } from './buildingGeometry.js';

const LEVELS = [0, 1, 2];
const HYSTERESIS = 12; // m, stops a chunk flickering between two levels at the boundary

/** Merged building meshes, one per chunk and level of detail. Only one level shows at a time. */
export class BuildingChunks {
  constructor(buildings, chunkSize, material) {
    this.group = new THREE.Group();
    this.group.name = 'Buildings';
    this.material = material;
    this.chunks = [];

    const cells = new Map();
    for (const building of buildings) {
      const key = `${Math.floor(building.x / chunkSize)},${Math.floor(building.z / chunkSize)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(building);
    }
    this.pending = [...cells.values()];
  }

  /** Builds the next few chunks and returns whether any are left, so loading can show progress. */
  buildNext(count) {
    for (const buildings of this.pending.splice(0, count)) {
      const box = new THREE.Box3();
      for (const building of buildings) {
        const { minX, minZ, maxX, maxZ } = bounds(building.base);
        box.expandByPoint(new THREE.Vector3(minX, 0, minZ));
        box.expandByPoint(new THREE.Vector3(maxX, building.height, maxZ));
      }
      const meshes = LEVELS.map((detail) => {
        const mesh = new THREE.Mesh(createBuildingGeometry(buildings, detail), this.material);
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.visible = false;
        this.group.add(mesh);
        return mesh;
      });
      this.chunks.push({ box, meshes, level: 2 });
    }
    return this.pending.length > 0;
  }

  /** Meshes for the city-wide shadow map. */
  getShadowMeshes() {
    return this.chunks.map((chunk) => chunk.meshes[1]);
  }

  update(cameraPosition, { detailDistance, massingDistance }) {
    for (const chunk of this.chunks) {
      const distance = chunk.box.distanceToPoint(cameraPosition);
      const limits = [detailDistance, massingDistance];
      let level = limits.findIndex((limit, i) => distance < limit + (chunk.level <= i ? HYSTERESIS : 0));
      if (level === -1) level = 2;
      chunk.level = level;
      chunk.meshes.forEach((mesh, i) => { mesh.visible = i === level; });
    }
  }

  dispose() {
    for (const { meshes } of this.chunks) for (const mesh of meshes) mesh.geometry.dispose();
    this.group.clear();
  }
}

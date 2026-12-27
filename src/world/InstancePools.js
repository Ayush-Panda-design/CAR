import * as THREE from 'three';

/**
 * Draws all repeated props with one InstancedMesh per model.
 *
 * Instances are grouped into square cells. Each frame, every pool works out which cells are
 * close enough and in view, and copies their matrices into its mesh only when that set
 * changes. The cost therefore depends on what is visible, not on the size of the city.
 */
export class InstancePools {
  constructor(settings) {
    this.settings = settings;
    this.sources = new Map();
    this.pools = [];
    this.group = new THREE.Group();
    this.group.name = 'Props';
    this.frustum = new THREE.Frustum();
    this.viewProjection = new THREE.Matrix4();
    this.color = new THREE.Color();
  }

  /** Records one instance. Must be called before build. */
  add(source, x, y, z, angle, { scale = [1, 1, 1], color = null, shade = 1 } = {}) {
    if (!this.sources.has(source)) this.sources.set(source, new Map());
    const cells = this.sources.get(source);
    const { cellSize } = this.settings;
    const key = `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;
    if (!cells.has(key)) cells.set(key, { box: new THREE.Box3(), matrices: [], colors: [], count: 0 });
    const cell = cells.get(key);

    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    cell.matrices.push(
      cosine * scale[0], 0, -sine * scale[0], 0,
      0, scale[1], 0, 0,
      sine * scale[2], 0, cosine * scale[2], 0,
      x, y, z, 1,
    );
    this.color.set(color ?? 0xffffff).multiplyScalar(shade);
    cell.colors.push(this.color.r, this.color.g, this.color.b);
    cell.box.expandByPoint(new THREE.Vector3(x, y, z));
    cell.count += 1;
  }

  /**
   * A point of every instance of one model, such as the head of each lamp. offset is in the
   * model's own space. Returns x, y, z triples. Must be called before build.
   */
  pointsOf(source, [x, y, z]) {
    const points = [];
    for (const { matrices } of this.sources.get(source)?.values() ?? []) {
      for (let i = 0; i < matrices.length; i += 16) {
        for (let row = 0; row < 3; row += 1) {
          points.push(matrices[i + row] * x + matrices[i + 4 + row] * y + matrices[i + 8 + row] * z + matrices[i + 12 + row]);
        }
      }
    }
    return points;
  }

  /**
   * definitions: { name, source, geometry, material, castShadow, from }
   * Draw distances are looked up by name. `from` names another pool, and makes this one
   * start where that one ends, which is how trees switch models.
   */
  build(definitions) {
    for (const definition of definitions) {
      const cells = [...(this.sources.get(definition.source)?.values() ?? [])];
      const capacity = cells.reduce((sum, cell) => sum + cell.count, 0);
      if (capacity === 0) continue;

      const { geometry, material, castShadow = false } = definition;
      geometry.computeBoundingSphere();
      const reach = geometry.boundingSphere.radius + geometry.boundingSphere.center.length();
      const mesh = new THREE.InstancedMesh(geometry, material, capacity);
      mesh.name = definition.name;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const usesColor = material.isMeshLambertMaterial;
      if (usesColor) {
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
        mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      }
      mesh.count = 0;
      mesh.frustumCulled = false; // cells are culled instead
      mesh.castShadow = castShadow;
      mesh.receiveShadow = usesColor;
      this.group.add(mesh);

      this.pools.push({
        ...definition,
        mesh,
        usesColor,
        visible: [],
        cells: cells.map((cell) => ({
          count: cell.count,
          box: cell.box.clone().expandByScalar(reach * 1.8),
          matrices: new Float32Array(cell.matrices),
          colors: new Float32Array(cell.colors),
        })),
      });
    }
    this.sources.clear();
  }

  update(camera, distanceScale) {
    const { drawDistance, alwaysVisibleRadius } = this.settings;
    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.viewProjection);

    for (const pool of this.pools) {
      const far = drawDistance[pool.name] * distanceScale;
      const near = pool.from ? drawDistance[pool.from] * distanceScale : 0;
      const visible = [];
      let changed = false;
      for (let i = 0; i < pool.cells.length; i += 1) {
        const { box } = pool.cells[i];
        const distance = box.distanceToPoint(camera.position);
        if (distance >= far || distance < near) continue;
        if (distance > alwaysVisibleRadius && !this.frustum.intersectsBox(box)) continue;
        if (pool.visible[visible.length] !== i) changed = true;
        visible.push(i);
      }
      if (changed || visible.length !== pool.visible.length) this.fill(pool, visible);
    }
  }

  fill(pool, visible) {
    const { mesh, cells, usesColor } = pool;
    let offset = 0;
    for (const index of visible) {
      const cell = cells[index];
      mesh.instanceMatrix.array.set(cell.matrices, offset * 16);
      if (usesColor) mesh.instanceColor.array.set(cell.colors, offset * 3);
      offset += cell.count;
    }
    mesh.count = offset;
    mesh.visible = offset > 0;
    pool.visible = visible;
    if (offset === 0) return;

    for (const attribute of usesColor ? [mesh.instanceMatrix, mesh.instanceColor] : [mesh.instanceMatrix]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, offset * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }

  dispose() {
    for (const { mesh } of this.pools) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.pools = [];
    this.group.clear();
  }
}

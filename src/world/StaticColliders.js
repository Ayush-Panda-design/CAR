import * as CANNON from 'cannon-es';
import { bounds, centroid, isAxisAlignedRectangle } from '../core/utils/polygon.js';

const SLAB_THICKNESS = 0.5; // m of sidewalk collider below street level

/**
 * Static physics shapes made from the same data as the visuals. Only shapes near the player
 * are in the physics world, so its size does not depend on the size of the city.
 *
 * Collider descriptions:
 *   { type: 'box', x, y, z, hx, hy, hz, slope }   slope tilts it along X, in radians
 *   { type: 'prism', polygon, y0, y1 }            for blocks cut by the diagonal avenue
 */
export class StaticColliders {
  constructor(physics, settings) {
    this.physics = physics;
    this.settings = settings;
    this.descriptions = [];
    this.cells = new Map();
    this.active = new Map();
    this.focusKey = null;
  }

  addAll(descriptions) {
    this.descriptions.push(...descriptions);
  }

  addLayout(layout, buildings, curbHeight) {
    const { land } = layout;
    this.descriptions.push(
      // Street level, as one slab below the whole island.
      createBox({ minX: land.minX, minZ: land.minZ, maxX: land.maxX, maxZ: land.maxZ }, -2, 0),
      createBox({ minX: layout.bridge.endX, minZ: layout.bridge.z - 60, maxX: layout.bridge.endX + 120, maxZ: layout.bridge.z + 60 }, -2, 0),
      ...layout.blocks.map(({ slab }) => createPrism(slab, -SLAB_THICKNESS, curbHeight)),
      ...buildings.map(({ base, height }) => createPrism(base, 0, height)),
      ...createShoreRails(layout),
    );
  }

  /** Sorts all shapes into cells. A large shape is listed in every cell it touches. */
  build() {
    const { cellSize } = this.settings;
    this.descriptions.forEach((description, id) => {
      const { minX, minZ, maxX, maxZ } = getExtent(description);
      for (let x = Math.floor(minX / cellSize); x <= Math.floor(maxX / cellSize); x += 1) {
        for (let z = Math.floor(minZ / cellSize); z <= Math.floor(maxZ / cellSize); z += 1) {
          const key = `${x},${z}`;
          if (!this.cells.has(key)) this.cells.set(key, []);
          this.cells.get(key).push(id);
        }
      }
    });
  }

  /** Activates the cells around a position. Does nothing until it enters another cell. */
  update({ x, z }) {
    const { cellSize, activeCells } = this.settings;
    const cellX = Math.floor(x / cellSize);
    const cellZ = Math.floor(z / cellSize);
    const key = `${cellX},${cellZ}`;
    if (key === this.focusKey) return;
    this.focusKey = key;

    const wanted = new Set();
    for (let i = -activeCells; i <= activeCells; i += 1) {
      for (let j = -activeCells; j <= activeCells; j += 1) {
        for (const id of this.cells.get(`${cellX + i},${cellZ + j}`) ?? []) wanted.add(id);
      }
    }
    for (const [id, body] of this.active) {
      if (wanted.has(id)) continue;
      this.physics.world.removeBody(body);
      this.active.delete(id);
    }
    for (const id of wanted) {
      if (this.active.has(id)) continue;
      const body = createBody(this.descriptions[id], this.physics.materials.city);
      this.physics.world.addBody(body);
      this.active.set(id, body);
    }
  }

  dispose() {
    for (const body of this.active.values()) this.physics.world.removeBody(body);
    this.active.clear();
    this.cells.clear();
    this.descriptions = [];
  }
}

function createBox({ minX, minZ, maxX, maxZ }, y0, y1) {
  return {
    type: 'box',
    x: (minX + maxX) / 2, y: (y0 + y1) / 2, z: (minZ + maxZ) / 2,
    hx: (maxX - minX) / 2, hy: (y1 - y0) / 2, hz: (maxZ - minZ) / 2,
  };
}

function createPrism(polygon, y0, y1) {
  if (isAxisAlignedRectangle(polygon)) return createBox(bounds(polygon), y0, y1);
  return { type: 'prism', polygon, y0, y1 };
}

/**
 * Waterfront railings, left open where the bridge starts. They are taller and thicker than
 * they look, so a fast car cannot be pushed over or through them.
 */
function createShoreRails({ land, bridge }) {
  const inset = 0.6;
  const depth = 2;
  const rail = (minX, minZ, maxX, maxZ) => createBox({ minX, minZ, maxX, maxZ }, 0, 6);
  const { minX, minZ, maxX, maxZ } = land;
  const gapStart = bridge.z - bridge.halfWidth;
  const gapEnd = bridge.z + bridge.halfWidth;
  return [
    rail(minX - depth, minZ, minX + inset, maxZ),
    rail(maxX - inset, minZ, maxX + depth, gapStart),
    rail(maxX - inset, gapEnd, maxX + depth, maxZ),
    rail(minX, minZ - depth, maxX, minZ + inset),
    rail(minX, maxZ - inset, maxX, maxZ + depth),
  ];
}

function getExtent(description) {
  if (description.type === 'prism') return bounds(description.polygon);
  const { x, z, hx, hz } = description;
  return { minX: x - hx, minZ: z - hz, maxX: x + hx, maxZ: z + hz };
}

function createBody(description, material) {
  const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material });
  if (description.type === 'box') {
    const { x, y, z, hx, hy, hz, slope = 0 } = description;
    body.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)));
    body.position.set(x, y, z);
    if (slope !== 0) body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 0, 1), slope);
    return body;
  }

  const { polygon, y0, y1 } = description;
  const [cx, cz] = centroid(polygon);
  const count = polygon.length;
  const halfHeight = (y1 - y0) / 2;
  const vertices = [-halfHeight, halfHeight].flatMap((y) => polygon.map(([x, z]) => new CANNON.Vec3(x - cx, y, z - cz)));
  // Faces are listed counter-clockwise as seen from outside.
  const faces = [
    Array.from({ length: count }, (_, i) => count - 1 - i),
    Array.from({ length: count }, (_, i) => count + i),
    ...polygon.map((_, i) => {
      const next = (i + 1) % count;
      return [i, next, count + next, count + i];
    }),
  ];
  body.addShape(new CANNON.ConvexPolyhedron({ vertices, faces }));
  body.position.set(cx, (y0 + y1) / 2, cz);
  return body;
}

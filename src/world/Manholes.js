import * as THREE from 'three';
import { Random } from '../core/utils/random.js';
import { getBridgeDeckHeight } from './CityLayout.js';

const STRETCH = 34; // m of road that holds one cover
const RADIUS = 0.5;

/**
 * Picks where the manhole covers lie: one in each stretch of road, in a lane. Each entry is
 * { x, y, z, pick }, where pick is a random number that others can use to choose some.
 */
export function placeManholes(layout, graph, config, seed) {
  const random = Random.for(seed, 'manholes');
  const manholes = [];
  for (const edge of graph.edges) {
    const { lanesPerDirection, laneWidth } = config.roads[edge.road];
    const [dx, dz] = edge.direction;
    const node = graph.nodes[edge.a];
    const length = edge.length - edge.setbackA - edge.setbackB;
    for (let start = 0; start + STRETCH * 0.6 < length; start += STRETCH) {
      const along = edge.setbackA + Math.min(length - 7, start + (0.3 + 0.4 * random.next()) * STRETCH);
      const across = (random.next() - 0.5) * 1.5 * lanesPerDirection * laneWidth;
      const x = node.x + dx * along - dz * across;
      const z = node.z + dz * along + dx * across;
      const y = edge.road === 'bridge' ? getBridgeDeckHeight(layout.bridge, x) + 0.02 : 0;
      manholes.push({ x, y, z, pick: random.next() });
    }
  }
  return manholes;
}

/** All covers in one instanced mesh. */
export function createManholeMesh(manholes, materials) {
  const geometry = new THREE.CircleGeometry(RADIUS, 24).rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geometry, materials.manhole, manholes.length);
  const matrix = new THREE.Matrix4();
  manholes.forEach(({ x, y, z }, i) => mesh.setMatrixAt(i, matrix.makeTranslation(x, y + 0.016, z)));
  mesh.name = 'Manholes';
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  return mesh;
}

/** A cast-iron cover: a rim and a grid of studs. */
export function createManholeTexture(anisotropy) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  context.fillStyle = '#35373a';
  context.fillRect(0, 0, size, size);
  context.fillStyle = '#55585c';
  for (let x = 14; x < size - 14; x += 17) {
    for (let y = 14; y < size - 14; y += 17) context.fillRect(x, y, 9, 9);
  }
  context.strokeStyle = '#5f6266';
  context.lineWidth = 9;
  context.beginPath();
  context.arc(size / 2, size / 2, size / 2 - 7, 0, Math.PI * 2);
  context.stroke();
  context.strokeStyle = '#1c1d1f';
  context.lineWidth = 3;
  context.beginPath();
  context.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
  context.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

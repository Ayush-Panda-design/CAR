import * as THREE from 'three';
import { edges, inset, insetVertices, rectangle, roundCorners } from '../core/utils/polygon.js';
import { getBridgeDeckHeight } from './CityLayout.js';
import { createManholeMesh, placeManholes } from './Manholes.js';
import { MeshWriter } from './MeshWriter.js';

const ASPHALT_TILE = 7; // m per texture repeat
const SIDEWALK_TILE = 6;
const GRASS_TILE = 9;
const BRIDGE_MARKING_STEP = 12;

const COLORS = { paving: 0xffffff, plaza: 0xd9cfc6, curbTop: 0xe4e0da, curbSide: 0xb5b0a8, yard: 0xc8d0b8, wall: 0x8d877e };

/** Builds the asphalt, sidewalks with curbs, back gardens and road markings. */
export function createRoads(layout, graph, config, materials) {
  const group = new THREE.Group();
  group.name = 'Roads';
  group.add(
    createAsphalt(layout, materials),
    createSidewalks(layout, config, materials),
    createYards(layout, materials),
    createMarkings(layout, graph, config, materials),
  );
  const manholes = placeManholes(layout, graph, config, config.seed);
  group.add(createManholeMesh(manholes, materials));
  group.userData.manholes = manholes;
  return group;
}

/** One surface below the whole city. Raised sidewalk blocks cover it where there is no road. */
function createAsphalt({ land, bridge }, materials) {
  const writer = new MeshWriter();
  writer.polygon(rectangle(land.minX, land.minZ, land.maxX, land.maxZ), 0, 0xffffff, 1 / ASPHALT_TILE);
  // Turning area at the far end of the bridge.
  writer.polygon(
    rectangle(bridge.endX - 1, bridge.z - 32, bridge.endX + 62, bridge.z + 32), 0.02, 0xffffff, 1 / ASPHALT_TILE,
  );
  const mesh = new THREE.Mesh(writer.build(), materials.asphalt);
  mesh.name = 'Asphalt';
  mesh.receiveShadow = true;
  return mesh;
}

function createSidewalks(layout, config, materials) {
  const { height, rimWidth, cornerRadius, cornerSegments } = config.curb;
  const writer = new MeshWriter();
  const { land, plaza } = layout;

  for (const block of layout.blocks) {
    const outline = block.kind === 'promenade'
      ? block.slab
      : roundCorners(block.slab, cornerRadius, cornerSegments);
    const rim = insetVertices(outline, rimWidth);
    const [first] = block.slab;
    const nearPlaza = Math.hypot(first[0] - plaza.x, first[1] - plaza.z) < 190;
    writer.polygon(rim, height, nearPlaza ? COLORS.plaza : COLORS.paving, 1 / SIDEWALK_TILE);

    outline.forEach((a, i) => {
      const next = (i + 1) % outline.length;
      const b = outline[next];
      writer.quad(
        [a[0], height, a[1]], [b[0], height, b[1]], [rim[next][0], height, rim[next][1]], [rim[i][0], height, rim[i][1]],
        COLORS.curbTop, { uvScale: 1 / SIDEWALK_TILE },
      );
      writer.quad(
        [a[0], -0.02, a[1]], [b[0], -0.02, b[1]], [b[0], height, b[1]], [a[0], height, a[1]],
        COLORS.curbSide, { uvScale: 1 / SIDEWALK_TILE },
      );
    });
  }

  // Sea wall around the island.
  const shore = rectangle(land.minX, land.minZ, land.maxX, land.maxZ);
  for (const { a, b, length } of edges(shore)) {
    const bottom = -config.shore.wallDepth;
    writer.quad(
      [a[0], bottom, a[1]], [b[0], bottom, b[1]], [b[0], height, b[1]], [a[0], height, a[1]], COLORS.wall,
      { uvs: [[0, 0], [length / SIDEWALK_TILE, 0], [length / SIDEWALK_TILE, 1], [0, 1]] },
    );
  }

  const mesh = new THREE.Mesh(writer.build(), materials.sidewalk);
  mesh.name = 'Sidewalks';
  mesh.receiveShadow = true;
  return mesh;
}

/** Green back gardens between rows of houses. */
function createYards(layout, materials) {
  const writer = new MeshWriter();
  for (const block of layout.blocks) {
    if (block.district !== 'residential') continue;
    const yard = inset(block.build, 18);
    if (yard.length > 0) writer.polygon(yard, 0.19, COLORS.yard, 1 / GRASS_TILE);
  }
  const mesh = new THREE.Mesh(writer.build(), materials.grass);
  mesh.name = 'Yards';
  mesh.receiveShadow = true;
  return mesh;
}

/** One quad per road between two intersections. The markings shader draws the lines on it. */
function createMarkings(layout, graph, config, materials) {
  const positions = [];
  const roads = [];
  const lanes = [];
  const indices = [];

  for (const edge of graph.edges) {
    const { carriageway, lanesPerDirection, laneWidth } = config.roads[edge.road];
    const half = carriageway / 2;
    const isBridge = edge.road === 'bridge';
    const from = edge.setbackA;
    const length = edge.length - edge.setbackA - (isBridge ? 30 : edge.setbackB);
    if (length < 6) continue;
    const node = graph.nodes[edge.a];
    const [dx, dz] = edge.direction;
    const steps = isBridge ? Math.ceil(length / BRIDGE_MARKING_STEP) : 1;

    const first = positions.length / 3;
    for (let step = 0; step <= steps; step += 1) {
      const along = (length * step) / steps;
      const x = node.x + dx * (from + along);
      const z = node.z + dz * (from + along);
      const y = 0.012 + (isBridge ? getBridgeDeckHeight(layout.bridge, x) + 0.02 : 0);
      for (const across of [-half, half]) {
        positions.push(x - dz * across, y, z + dx * across);
        roads.push(across, along, length, half);
        lanes.push(lanesPerDirection, laneWidth, edge.id);
      }
      if (step === steps) continue;
      const i = first + step * 2;
      indices.push(i, i + 1, i + 3, i, i + 3, i + 2);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geometry.setAttribute('aRoad', new THREE.Float32BufferAttribute(roads, 4));
  geometry.setAttribute('aLanes', new THREE.Float32BufferAttribute(lanes, 3));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, materials.markings);
  mesh.name = 'RoadMarkings';
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  return mesh;
}

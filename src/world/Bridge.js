import * as THREE from 'three';
import { getBridgeDeckHeight } from './CityLayout.js';
import { MeshWriter } from './MeshWriter.js';

const COLORS = { steel: 0x7fa39c, darkSteel: 0x577a75, stone: 0xa59c8e, walkway: 0xb9b4aa, light: 0xffe2a8 };
const DECK_STEP = 12.7; // m
const ASPHALT_TILE = 7;
const WALKWAY_HEIGHT = 0.18;
const DECK_DEPTH = 1.9;
const RAIL_HEIGHT = 1.2;

/** Suspension bridge with stepped steel portals, main cables, hangers and lights. */
export class Bridge {
  constructor(bridge, config, materials) {
    this.group = new THREE.Group();
    this.group.name = 'Bridge';
    this.colliders = [];
    this.build(bridge, config, materials);
  }

  build(bridge, config, materials) {
    const { group, colliders } = this;
    const roadHalf = config.roads.bridge.carriageway / 2;
    const towers = bridge.towerFractions.map((t) => bridge.startX + (bridge.endX - bridge.startX) * t);

    const deckRoad = new MeshWriter();
    const frame = new MeshWriter();

    writeDeck(bridge, roadHalf, deckRoad, frame, colliders);
    for (const x of towers) writeTower(bridge, x, frame, colliders, config.shore);

    const cableZ = bridge.halfWidth + 0.9;
    const cableHeight = createCableProfile(bridge, towers);
    for (const side of [-1, 1]) {
      writeHangers(bridge, bridge.z + side * cableZ, cableHeight, towers, frame);
      group.add(createCable(bridge, bridge.z + side * cableZ, cableHeight, materials));
      // Anchor blocks at both ends of each cable.
      for (const x of [bridge.startX + 7, bridge.endX - 7]) {
        frame.box(x, -4, bridge.z + side * cableZ, 12, 10, 3.4, COLORS.stone);
        colliders.push({ type: 'box', x, y: 1, z: bridge.z + side * cableZ, hx: 6, hy: 5, hz: 1.7 });
      }
    }

    const road = new THREE.Mesh(deckRoad.build(), materials.asphalt);
    const structure = new THREE.Mesh(frame.build(), materials.props);
    for (const mesh of [road, structure]) mesh.receiveShadow = true;
    structure.castShadow = true;
    group.add(road, structure);
  }
}

function writeDeck(bridge, roadHalf, road, frame, colliders) {
  const { startX, endX, z, halfWidth } = bridge;
  const steps = Math.ceil((endX - startX) / DECK_STEP);
  const heightAt = (x) => getBridgeDeckHeight(bridge, x) + 0.02;

  for (let step = 0; step < steps; step += 1) {
    const x0 = startX + ((endX - startX) * step) / steps;
    const x1 = startX + ((endX - startX) * (step + 1)) / steps;
    const y0 = heightAt(x0);
    const y1 = heightAt(x1);
    /** Strip along the deck. za is the side that comes first when seen from its front. */
    const strip = (writer, za, zb, liftA, liftB, color, options) => writer.quad(
      [x0, y0 + liftA, z + za], [x0, y0 + liftB, z + zb], [x1, y1 + liftB, z + zb], [x1, y1 + liftA, z + za], color, options,
    );

    strip(road, -roadHalf, roadHalf, 0, 0, 0xffffff, { uvScale: 1 / ASPHALT_TILE });
    for (const side of [-1, 1]) {
      const inner = side * roadHalf;
      const outer = side * halfWidth;
      const [first, second] = side > 0 ? [inner, outer] : [outer, inner];
      strip(frame, first, second, WALKWAY_HEIGHT, WALKWAY_HEIGHT, COLORS.walkway);
      // Curb face, facing the road.
      if (side > 0) strip(frame, inner, inner, 0, WALKWAY_HEIGHT, COLORS.stone);
      else strip(frame, inner, inner, WALKWAY_HEIGHT, 0, COLORS.stone);
      // Outer girder.
      if (side > 0) strip(frame, outer, outer, WALKWAY_HEIGHT, -DECK_DEPTH, COLORS.darkSteel);
      else strip(frame, outer, outer, -DECK_DEPTH, WALKWAY_HEIGHT, COLORS.darkSteel);
      // Railing: two bars and a post per step.
      for (const lift of [0.62, RAIL_HEIGHT]) {
        writeBar(frame, x0, y0 + WALKWAY_HEIGHT + lift, x1, y1 + WALKWAY_HEIGHT + lift, z + outer, 0.11, COLORS.steel);
      }
      for (const t of [0, 0.5]) {
        frame.box(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z + outer, 0.12, RAIL_HEIGHT + 0.2, 0.12, COLORS.steel);
      }
    }
    strip(frame, halfWidth, -halfWidth, -DECK_DEPTH, -DECK_DEPTH, COLORS.darkSteel);

    const angle = Math.atan2(y1 - y0, x1 - x0);
    const length = Math.hypot(x1 - x0, y1 - y0);
    const middleX = (x0 + x1) / 2;
    const middleY = (y0 + y1) / 2;
    const slab = { type: 'box', x: middleX, hx: length / 2, slope: angle };
    colliders.push(
      { ...slab, y: middleY - 0.5, z, hy: 0.5, hz: halfWidth },
      { ...slab, y: middleY + WALKWAY_HEIGHT / 2, z: z - (roadHalf + halfWidth) / 2, hy: WALKWAY_HEIGHT / 2, hz: (halfWidth - roadHalf) / 2 },
      { ...slab, y: middleY + WALKWAY_HEIGHT / 2, z: z + (roadHalf + halfWidth) / 2, hy: WALKWAY_HEIGHT / 2, hz: (halfWidth - roadHalf) / 2 },
      // Much thicker and taller than the rails look, so a fast car cannot get through.
      { ...slab, y: middleY + 2, z: z - halfWidth - 1.4, hy: 2.5, hz: 1.5 },
      { ...slab, y: middleY + 2, z: z + halfWidth + 1.4, hy: 2.5, hz: 1.5 },
    );
  }
}

/** Thin bar between two points that share the same z. */
function writeBar(writer, x0, y0, x1, y1, z, size, color) {
  const h = size / 2;
  writer.quad([x0, y0 - h, z + h], [x1, y1 - h, z + h], [x1, y1 + h, z + h], [x0, y0 + h, z + h], color);
  writer.quad([x1, y1 - h, z - h], [x0, y0 - h, z - h], [x0, y0 + h, z - h], [x1, y1 + h, z - h], color);
  writer.quad([x0, y0 + h, z + h], [x1, y1 + h, z + h], [x1, y1 + h, z - h], [x0, y0 + h, z - h], color);
}

function writeTower(bridge, x, frame, colliders, shore) {
  const { z, halfWidth, towerHeight } = bridge;
  const deck = getBridgeDeckHeight(bridge, x);
  const legZ = halfWidth + 1.4;
  const stages = [
    { from: -shore.wallDepth - 4, to: 3, width: 11, depth: 7, color: COLORS.stone },
    { from: 3, to: 40, width: 5.6, depth: 3.6, color: COLORS.steel },
    { from: 40, to: 72, width: 4.6, depth: 3, color: COLORS.steel },
    { from: 72, to: towerHeight, width: 3.6, depth: 2.4, color: COLORS.steel },
  ];

  for (const side of [-1, 1]) {
    const legCenter = z + side * legZ;
    for (const { from, to, width, depth, color } of stages) {
      frame.box(x, from, legCenter, width, to - from, depth, color);
      if (from < 0) continue;
      // Raised ribs and a collar emphasise the height.
      frame.box(x, from, legCenter, width * 0.4, to - from, depth + 0.7, COLORS.darkSteel);
      frame.box(x, to - 0.9, legCenter, width + 1, 0.9, depth + 1, COLORS.darkSteel);
    }
    frame.box(x, towerHeight, legCenter, 2.4, 5, 1.8, COLORS.steel);
    frame.box(x, towerHeight + 5, legCenter, 1.7, 2.6, 1.7, COLORS.light, { glow: [5, 0.15] });
    colliders.push({ type: 'box', x, y: 18, z: legCenter, hx: 2.8, hy: 22, hz: 1.8 });
  }

  // Cross beams, each with a stepped arch below.
  const span = legZ * 2;
  for (const y of [deck + 27, 70, towerHeight - 5]) {
    frame.box(x, y, z, 2.6, 4, span, COLORS.steel);
    for (let i = 1; i <= 4; i += 1) {
      const reach = span * 0.5 * Math.pow(1 - i / 5, 1.6);
      for (const side of [-1, 1]) {
        frame.box(x, y - i * 1.3, z + side * (legZ - reach / 2), 2, 1.3, reach, COLORS.darkSteel);
      }
    }
    for (let i = -3; i <= 3; i += 1) frame.box(x, y + 0.7, z + i * 3.1, 2.9, 2.6, 0.8, COLORS.darkSteel);
  }
  frame.box(x, deck - 5, z, 4, 3, span, COLORS.darkSteel);
}

/** Height of the main cable at any point along the bridge. */
function createCableProfile(bridge, [first, second]) {
  const top = bridge.towerHeight + 1;
  const { startX, endX, cableSag } = bridge;
  return (x) => {
    if (x < first || x > second) {
      const anchor = x < first ? startX + 7 : endX - 7;
      const tower = x < first ? first : second;
      const t = THREE.MathUtils.clamp((x - anchor) / (tower - anchor), 0, 1);
      return 5 + (top - 5) * (t * 0.75 + t * t * 0.25);
    }
    const t = (x - first) / (second - first);
    return top - top * cableSag * 4 * t * (1 - t) * 0.92;
  };
}

function createCable(bridge, z, heightAt, materials) {
  const points = [];
  const steps = 72;
  for (let i = 0; i <= steps; i += 1) {
    const x = bridge.startX + 7 + ((bridge.endX - bridge.startX - 14) * i) / steps;
    points.push(new THREE.Vector3(x, heightAt(x), z));
  }
  const geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 144, 0.42, 6);
  const color = new THREE.Color(COLORS.darkSteel);
  const count = geometry.attributes.position.count;
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: count * 3 }, (_, i) => color.toArray()[i % 3]), 3));
  geometry.setAttribute('aGlow', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  return new THREE.Mesh(geometry, materials.props);
}

function writeHangers(bridge, z, heightAt, towers, frame) {
  for (let x = bridge.startX + 30; x < bridge.endX - 28; x += bridge.hangerSpacing) {
    if (towers.some((tower) => Math.abs(tower - x) < 5)) continue;
    const bottom = getBridgeDeckHeight(bridge, x);
    const top = heightAt(x);
    if (top - bottom < 2) continue;
    frame.box(x, bottom, z, 0.16, top - bottom, 0.16, COLORS.steel);
    // String of lights along the cable.
    frame.box(x, top + 0.4, z, 0.55, 0.55, 0.55, COLORS.light, { glow: [6, 0.1] });
  }
}

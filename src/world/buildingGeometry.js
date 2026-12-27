import * as THREE from 'three';
import { bounds, edges, insetVertices } from '../core/utils/polygon.js';
import { FACADE_LAYERS } from './facadeTextures.js';
import { faceNormal } from './MeshWriter.js';

const LAYER_INDEX = Object.fromEntries(FACADE_LAYERS.map((name, index) => [name, index]));
const SHOP_BAY = 5.2; // m
const PARAPET = { height: 1, thickness: 0.4 };
const ROOF_TILE = 2.4; // m per texture cell

/**
 * Builds one merged geometry for a group of buildings.
 *   detail 0   tiers, shop fronts, parapets, cornices and belt courses
 *   detail 1   tiers and shop fronts
 *   detail 2   one plain box per building; towers keep their tiers so the skyline holds
 */
export function createBuildingGeometry(buildings, detail) {
  const writer = new FacadeWriter();
  for (const building of buildings) {
    if (detail === 2 && !building.keepTiers && building.height < 75) writeImpostor(writer, building);
    else writeBuilding(writer, building, detail);
  }
  return writer.build();
}

function writeImpostor(writer, building) {
  writer.prism(building.base, building.base, 0, () => building.height, () => surface(building, building.layer));
  writer.roof(building.base, () => building.height, roofSurface(building));
}

function writeBuilding(writer, building, detail) {
  const { groundHeight, tiers, fronts, style } = building;
  const usesLobby = style === 'glass' || building.isSpire || (style === 'deco' && building.seed % 3 === 0);

  tiers.forEach((tier, index) => {
    const isBase = index === 0;
    const box = bounds(tier.top);
    const middle = (box.minX + box.maxX) / 2;
    const half = (box.maxX - box.minX) / 2;
    const topAt = ([x]) => tier.y1 + (tier.slant * (x - middle)) / half;
    let start = tier.y0;

    if (isBase && groundHeight > 0 && detail < 2) {
      start = groundHeight;
      writer.prism(tier.bottom, tier.bottom, 0, () => groundHeight, (edgeIndex) => {
        const layer = usesLobby ? 'lobby' : 'storefront';
        return fronts[edgeIndex]
          ? { ...surface(building, layer), tint: usesLobby ? building.tint : 0xffffff, bay: SHOP_BAY, singleFloor: true }
          : surface(building, 'blankBrick');
      });
    }

    writer.prism(tier.bottom, tier.top, start, topAt, (edgeIndex, edge) => {
      const isPartyWall = (style === 'brownstone' || style === 'brick') && !fronts[edgeIndex] && Math.abs(edge.nx) > 0.9;
      return surface(building, isPartyWall ? 'blankBrick' : tier.layer);
    });
    writer.roof(tier.top, topAt, roofSurface(building));
    if (detail === 0) writeTrim(writer, building, tier, isBase, topAt);
  });
}

function writeTrim(writer, building, tier, isBase, topAt) {
  const { style, groundHeight, fronts } = building;
  const stone = { ...surface(building, 'stone'), reflectivity: 0 };
  if (tier.slant === 0) writer.parapet(tier.top, topAt(tier.top[0]), PARAPET, stone);
  if (!isBase || style === 'glass') return;

  edges(tier.bottom).forEach((edge, index) => {
    if (!fronts[index]) return;
    if (groundHeight > 0) writer.ledge(edge, groundHeight - 0.15, groundHeight + 0.4, 0.3, stone);
    if (style === 'brownstone' || style === 'brick') {
      // Two stacked ledges read as a bracketed cornice.
      writer.ledge(edge, tier.y1 - 0.15, tier.y1 + 0.35, 0.45, stone);
      writer.ledge(edge, tier.y1 + 0.35, tier.y1 + 0.8, 0.85, stone);
    } else {
      writer.ledge(edge, tier.y1 - 0.4, tier.y1 + 0.3, 0.4, stone);
    }
  });
}

function surface(building, layer) {
  return {
    layer: LAYER_INDEX[layer],
    tint: building.tint,
    seed: building.seed,
    lit: building.lit,
    reflectivity: building.reflectivity,
    bay: building.bay,
    floorHeight: building.floorHeight,
    singleFloor: false,
  };
}

function roofSurface(building) {
  return { ...surface(building, 'roof'), tint: building.seed % 4 === 0 ? 0xf2f0ea : 0xc4c0b8, reflectivity: 0 };
}

class FacadeWriter {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.colors = [];
    this.facades = [];
    this.indices = [];
    this.color = new THREE.Color();
  }

  vertices(points, normal, uvs, { layer, tint, seed, lit, reflectivity }) {
    const first = this.positions.length / 3;
    this.color.set(tint);
    points.forEach((point, i) => {
      this.positions.push(point[0], point[1], point[2]);
      this.normals.push(normal[0], normal[1], normal[2]);
      this.uvs.push(uvs[i][0], uvs[i][1]);
      this.colors.push(this.color.r, this.color.g, this.color.b);
      this.facades.push(layer, seed, lit, reflectivity);
    });
    return first;
  }

  quad(a, b, c, d, uvs, style) {
    const first = this.vertices([a, b, c, d], faceNormal(a, b, d), uvs, style);
    this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  /** Walls between two outlines with the same number of points. */
  prism(bottom, top, y0, topAt, getSurface) {
    const topEdges = edges(top);
    edges(bottom).forEach((edge, i) => {
      const style = getSurface(i, edge);
      const upper = topEdges[i];
      const bays = Math.max(1, Math.round(edge.length / style.bay));
      const uPerMeter = bays / edge.length;
      // Tapered walls crop windows at their sides instead of squeezing them.
      const halfTop = (upper.length * uPerMeter) / 2;
      const middle = bays / 2 + (style.seed % 4);
      const yA = topAt(upper.a);
      const yB = topAt(upper.b);
      const base = style.singleFloor ? style.seed % 4 : (style.seed >> 2) % 4;
      const rows = (y) => (style.singleFloor ? base + 1 : base + (y - y0) / style.floorHeight);
      this.quad(
        [edge.a[0], y0, edge.a[1]], [edge.b[0], y0, edge.b[1]], [upper.b[0], yB, upper.b[1]], [upper.a[0], yA, upper.a[1]],
        [[middle - bays / 2, base], [middle + bays / 2, base], [middle + halfTop, rows(yB)], [middle - halfTop, rows(yA)]],
        style,
      );
    });
  }

  roof(polygon, topAt, style) {
    const points = polygon.map((point) => [point[0], topAt(point), point[1]]);
    const uvs = polygon.map(([x, z]) => [x / ROOF_TILE, z / ROOF_TILE]);
    const first = this.vertices(points, faceNormal(points[0], points[1], points.at(-1)), uvs, style);
    for (let i = 1; i < points.length - 1; i += 1) this.indices.push(first, first + i, first + i + 1);
  }

  parapet(polygon, y, { height, thickness }, style) {
    const inner = insetVertices(polygon, thickness);
    const top = y + height;
    polygon.forEach((a, i) => {
      const next = (i + 1) % polygon.length;
      const b = polygon[next];
      const innerA = inner[i];
      const innerB = inner[next];
      const width = Math.hypot(b[0] - a[0], b[1] - a[1]) / 3;
      const uvs = [[0, 0], [width, 0], [width, 0.3], [0, 0.3]];
      this.quad([a[0], y, a[1]], [b[0], y, b[1]], [b[0], top, b[1]], [a[0], top, a[1]], uvs, style);
      this.quad([a[0], top, a[1]], [b[0], top, b[1]], [innerB[0], top, innerB[1]], [innerA[0], top, innerA[1]], uvs, style);
      this.quad([innerB[0], y, innerB[1]], [innerA[0], y, innerA[1]], [innerA[0], top, innerA[1]], [innerB[0], top, innerB[1]], uvs, style);
    });
  }

  /** Box that sticks out from a wall along its whole length. */
  ledge(edge, y0, y1, depth, style) {
    const { a, b, nx, nz, length } = edge;
    const outA = [a[0] + nx * depth, a[1] + nz * depth];
    const outB = [b[0] + nx * depth, b[1] + nz * depth];
    const width = length / 3;
    const uvs = [[0, 0], [width, 0], [width, 0.2], [0, 0.2]];
    this.quad([outA[0], y0, outA[1]], [outB[0], y0, outB[1]], [outB[0], y1, outB[1]], [outA[0], y1, outA[1]], uvs, style);
    this.quad([outA[0], y1, outA[1]], [outB[0], y1, outB[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], uvs, style);
    this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [outB[0], y0, outB[1]], [outA[0], y0, outA[1]], uvs, style);
    this.quad([a[0], y0, a[1]], [outA[0], y0, outA[1]], [outA[0], y1, outA[1]], [a[0], y1, a[1]], uvs, style);
    this.quad([outB[0], y0, outB[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [outB[0], y1, outB[1]], uvs, style);
  }

  build() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('aFacadeUv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('aFacade', new THREE.Float32BufferAttribute(this.facades, 4));
    geometry.setIndex(this.indices);
    return geometry;
  }
}

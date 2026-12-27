import * as THREE from 'three';
import { Random } from '../core/utils/random.js';
import { rectangle } from '../core/utils/polygon.js';
import { createBuildingGeometry } from './buildingGeometry.js';
import { MeshWriter } from './MeshWriter.js';

const CROWN = {
  stone: 0xe6d6b4,
  metal: 0xc9a45c,
  darkMetal: 0x8c6f3c,
  light: 0xffdca0,
  drums: [
    { radius: 12.2, height: 11 },
    { radius: 9.6, height: 10 },
    { radius: 7.1, height: 9 },
    { radius: 4.7, height: 8 },
  ],
  finBase: 14.2,
  finHeight: 47,
  needleHeight: 46,
};

/** Crown of the spire tower: stacked lanterns held between eight curved bronze fins. */
export function createSpireCrown(building, materials) {
  const writer = new MeshWriter();
  const { x, z, height } = building;
  let y = height;

  for (const { radius, height: drumHeight } of CROWN.drums) {
    writeRing(writer, x, y, z, radius * 1.1, 1.1, CROWN.stone);
    writeRing(writer, x, y + 1.1, z, radius * 0.9, drumHeight - 1.1, CROWN.darkMetal);
    for (let i = 0; i < 16; i += 1) {
      // Tall lit slots around each drum.
      const angle = ((i + 0.5) / 16) * Math.PI * 2;
      const distance = radius * 0.9;
      writer.box(
        x + Math.sin(angle) * distance, y + 1.8, z + Math.cos(angle) * distance,
        radius * 0.2, drumHeight - 3.2, 0.5, CROWN.light, { angle, glow: [6, 0.12] },
      );
    }
    y += drumHeight;
  }
  writeRing(writer, x, y, z, 3.4, 1.2, CROWN.metal);
  y += 1.2;

  for (let i = 0; i < 8; i += 1) writeFin(writer, x, height, z, ((i + 0.5) / 8) * Math.PI * 2);

  // Stepped needle with a beacon.
  let width = 2.6;
  for (let i = 0; i < 6; i += 1) {
    const section = CROWN.needleHeight / 6;
    writer.box(x, y, z, width, section, width, i % 2 === 0 ? CROWN.metal : CROWN.darkMetal, { angle: (i * Math.PI) / 8 });
    y += section;
    width *= 0.68;
  }
  writer.box(x, y, z, 0.9, 0.9, 0.9, 0xff4030, { glow: [6, 0.6] });

  const mesh = new THREE.Mesh(writer.build(), materials.props);
  mesh.name = 'SpireCrown';
  mesh.receiveShadow = true;
  return mesh;
}

function writeRing(writer, x, y, z, radius, height, color) {
  const sides = 16;
  const point = (i, py) => {
    const angle = (i / sides) * Math.PI * 2;
    return [x + Math.sin(angle) * radius, py, z + Math.cos(angle) * radius];
  };
  for (let i = 0; i < sides; i += 1) {
    writer.quad(point(i, y), point(i + 1, y), point(i + 1, y + height), point(i, y + height), color);
    writer.quad(point(i, y + height), point(i + 1, y + height), [x, y + height, z], [x, y + height, z], color);
  }
}

function writeFin(writer, x, y, z, angle) {
  const steps = 9;
  const sine = Math.sin(angle);
  const cosine = Math.cos(angle);
  const halfThickness = 0.45;
  const point = (radius, py, side) => [
    x + sine * radius + cosine * side * halfThickness, py, z + cosine * radius - sine * side * halfThickness,
  ];
  const profile = (step) => {
    const t = step / steps;
    const outer = CROWN.finBase * Math.pow(1 - t, 0.62) + 0.9;
    return { y: y + t * CROWN.finHeight, outer, inner: Math.max(0.2, outer - 2.6 * (1 - t) - 0.5) };
  };
  for (let step = 0; step < steps; step += 1) {
    const low = profile(step);
    const high = profile(step + 1);
    writer.quad(point(low.outer, low.y, -1), point(low.outer, low.y, 1), point(high.outer, high.y, 1), point(high.outer, high.y, -1), CROWN.metal);
    writer.quad(point(low.outer, low.y, 1), point(low.inner, low.y, 1), point(high.inner, high.y, 1), point(high.outer, high.y, 1), CROWN.metal);
    writer.quad(point(low.inner, low.y, -1), point(low.outer, low.y, -1), point(high.outer, high.y, -1), point(high.inner, high.y, -1), CROWN.metal);
  }
}

/** Low skylines across the water, so the city does not end at an empty horizon. */
export function createBackdrop(layout, config, materials, seed) {
  const group = new THREE.Group();
  group.name = 'Backdrop';
  const { backdrop } = config;
  const { bridge } = layout;
  const random = Random.for(seed, 'backdrop');
  const shores = [
    { minX: bridge.endX, maxX: bridge.endX + backdrop.depth, hasBridge: true },
    { minX: backdrop.westShoreX - backdrop.depth, maxX: backdrop.westShoreX, hasBridge: false },
  ];

  for (const { minX, maxX, hasBridge } of shores) {
    const land = new MeshWriter();
    const middle = (minX + maxX) / 2;
    land.box(middle, -8, 0, maxX - minX, 8, 3600, 0x7d8a66);
    group.add(new THREE.Mesh(land.build(), materials.props));

    const buildings = [];
    while (buildings.length < backdrop.buildingsPerShore) {
      const x = random.range(minX + 25, maxX - 25);
      const z = random.range(-1650, 1650);
      if (hasBridge && Math.abs(z - bridge.z) < 60) continue;
      buildings.push(createBackdropBuilding(x, z, config.buildings.styles, random));
    }
    group.add(new THREE.Mesh(createBuildingGeometry(buildings, 2), materials.facade));
  }
  return group;
}

function createBackdropBuilding(x, z, styles, random) {
  const name = random.pick(['brick', 'brick', 'brick', 'deco', 'glass']);
  const style = styles[name];
  const halfX = random.range(10, 20);
  const halfZ = random.range(12, 30);
  const base = rectangle(x - halfX, z - halfZ, x + halfX, z + halfZ);
  // Taller around the bridge and near the middle, like a second business district.
  const center = Math.exp(-((z / 520) ** 2));
  const floors = name === 'brick' ? random.int(4, 9) : Math.round(random.range(9, 16) + center * random.range(4, 26));
  const height = floors * style.floorHeight;
  return {
    style: name, base, x, z, height, groundHeight: 0, keepTiers: false,
    seed: random.int(1, 997), tint: random.pick(style.tints), layer: style.layer, bay: style.bay,
    floorHeight: style.floorHeight, lit: style.lit, reflectivity: style.reflectivity,
    fronts: [true, true, true, true],
    tiers: [{ bottom: base, top: base, y0: 0, y1: height, layer: style.layer, slant: 0 }],
  };
}

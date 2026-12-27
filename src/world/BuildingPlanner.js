import { Random } from '../core/utils/random.js';
import {
  area, bounds, centroid, clip, edges, inset, intersect, minimumWidth, rectangle,
} from '../core/utils/polygon.js';

/**
 * Divides blocks into lots and designs a building for each one, as plain data.
 *
 * Building fields:
 *   base, height   footprint and roof height, used by colliders
 *   tiers          stacked volumes: { bottom, top, y0, y1, layer, slant }
 *   fronts         for each base edge, whether it faces a road
 */
export function planBuildings(layout, config, seed) {
  const buildings = [];
  for (const block of layout.blocks) {
    if (block.build.length === 0) continue;
    const random = Random.for(seed, 'block', block.id);
    if (block.district === 'spire') {
      buildings.push(createSpire(block, config));
      continue;
    }
    for (const lot of divideBlock(block, random)) {
      const polygon = intersect(block.build, lot.rectangle);
      if (polygon.length === 0) continue;
      if (area(polygon) < Math.min(config.buildings.minLotArea, lot.minArea) || minimumWidth(polygon) < 5) continue;
      buildings.push(createBuilding(block, lot, polygon, layout, config, random));
    }
  }
  buildings.forEach((building, id) => { building.id = id; });
  return buildings;
}

// ---- Lots --------------------------------------------------------------------

function divideBlock(block, random) {
  const [x, z] = centroid(block.build);
  switch (block.district) {
    case 'residential':
      return rowHouses(block, random, 'brownstone');
    case 'village':
      return random.chance(0.35) ? rowHouses(block, random, 'brownstone') : perimeterLots(block, random, 'brick', [15, 25]);
    case 'garment':
      return perimeterLots(block, random, random.chance(0.45) ? 'deco' : 'brick', [20, 32]);
    case 'financial':
      return random.chance(0.5) ? towerLots(block, random, 'glass', [2, 3]) : towerLots(block, random, 'deco', [3, 4]);
    default: {
      // Midtown gets glassier towards its centre.
      const distance = Math.hypot(x - 40, z - 170);
      return random.chance(0.78 - distance / 620)
        ? towerLots(block, random, 'glass', [2, 3])
        : towerLots(block, random, 'deco', [3, 4]);
    }
  }
}

/** Two rows of narrow houses with gardens between them, and apartment blocks on the avenues. */
function rowHouses(block, random, style) {
  const { minX, minZ, maxX, maxZ } = getFullBlock(block);
  const endWidth = random.range(19, 25);
  const middleZ = (minZ + maxZ) / 2;
  const houseDepth = 17.5;
  const lots = [];

  for (const [x0, x1] of [[minX, minX + endWidth], [maxX - endWidth, maxX]]) {
    lots.push(makeLot([x0, minZ, x1, middleZ], 'brick', 85), makeLot([x0, middleZ, x1, maxZ], 'brick', 85));
  }
  for (const [z0, z1] of [[minZ, minZ + houseDepth], [maxZ - houseDepth, maxZ]]) {
    for (const [x0, x1] of splitRange(minX + endWidth, maxX - endWidth, [6.2, 7.6], random)) {
      lots.push(makeLot([x0, z0, x1, z1], style, 70));
    }
  }
  return lots;
}

function perimeterLots(block, random, style, widths) {
  const { minX, minZ, maxX, maxZ } = getFullBlock(block);
  const lots = [];
  const middleZ = (minZ + maxZ) / 2 + random.range(-4, 4);
  for (const [z0, z1] of [[minZ, middleZ], [middleZ, maxZ]]) {
    for (const [x0, x1] of splitRange(minX, maxX, widths, random)) {
      const mixed = random.chance(0.12) ? 'deco' : style;
      lots.push(makeLot([x0, z0, x1, z1], mixed, 85));
    }
  }
  return lots;
}

function towerLots(block, random, style, counts) {
  const { minX, minZ, maxX, maxZ } = getFullBlock(block);
  const width = (maxX - minX) / random.int(...counts);
  const lots = [];
  for (const [x0, x1] of splitRange(minX, maxX, [width * 0.85, width * 1.15], random)) {
    const splitDepth = style === 'deco' && random.chance(0.55);
    if (splitDepth) {
      const middleZ = (minZ + maxZ) / 2;
      lots.push(makeLot([x0, minZ, x1, middleZ], 'deco', 85));
      lots.push(makeLot([x0, middleZ, x1, maxZ], random.chance(0.3) ? 'brick' : 'deco', 85));
    } else {
      lots.push(makeLot([x0, minZ, x1, maxZ], style, 85));
    }
  }
  return lots;
}

function getFullBlock(block) {
  return bounds(block.build);
}

function makeLot([x0, z0, x1, z1], style, minArea) {
  return { rectangle: rectangle(x0, z0, x1, z1), style, minArea };
}

/** Splits a range into parts of varying size that fill it exactly. */
function splitRange(start, end, [minSize, maxSize], random) {
  const length = end - start;
  const count = Math.max(1, Math.round(length / ((minSize + maxSize) / 2)));
  const weights = Array.from({ length: count }, () => random.range(minSize, maxSize));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let position = start;
  return weights.map((weight) => {
    const from = position;
    position += (weight / total) * length;
    return [from, position];
  });
}

// ---- Buildings ---------------------------------------------------------------

function createBuilding(block, lot, polygon, layout, config, random) {
  let styleName = lot.style;
  const footprint = area(polygon);
  if (styleName === 'glass' && footprint < 650) styleName = 'deco';
  if (styleName === 'deco' && footprint < 260) styleName = 'brick';
  if (styleName === 'brownstone' && polygon.length !== 4) styleName = 'brick';

  const style = config.buildings.styles[styleName];
  const [x, z] = centroid(polygon);
  const building = {
    style: styleName,
    district: block.district,
    base: polygon,
    fronts: findFronts(polygon, block.build),
    x,
    z,
    seed: random.int(1, 997),
    tint: random.pick(style.tints),
    layer: style.altLayer && random.chance(0.45) ? style.altLayer : style.layer,
    bay: style.bay,
    floorHeight: style.floorHeight,
    lit: style.lit * random.range(0.6, 1.35),
    reflectivity: style.reflectivity,
    groundHeight: styleName === 'brownstone' ? 0 : config.buildings.groundFloorHeight,
    keepTiers: false,
    scaffold: 0,
    tiers: [],
  };

  const floors = chooseFloors(styleName, style.floors, block, building, layout, footprint, random);
  building.height = building.groundHeight + floors * style.floorHeight;

  if (styleName === 'glass') addGlassTiers(building, random);
  else if (styleName === 'deco') addDecoTiers(building, random);
  else addTier(building, polygon, polygon, 0, building.height);

  if (styleName !== 'glass' && building.height < 60 && random.chance(config.buildings.scaffoldChance)) {
    building.scaffold = random.int(2, 5);
  }
  return building;
}

function chooseFloors(styleName, [min, max], block, building, layout, footprint, random) {
  const { x, z } = building;
  const roll = random.next();
  if (styleName === 'glass') {
    // Tallest near the middle of each business district, giving the skyline two peaks.
    const midtown = Math.exp(-(((x - 60) / 230) ** 2) - (((z - 190) / 240) ** 2));
    const financial = 0.85 * Math.exp(-(((x - 60) / 220) ** 2) - (((z - 890) / 170) ** 2));
    const peak = Math.max(midtown, financial);
    return Math.round(min + (max - min) * peak * (0.25 + 0.75 * roll));
  }
  if (styleName === 'deco') {
    const isTowerDistrict = block.district === 'midtown' || block.district === 'financial';
    const limit = isTowerDistrict ? max : 24;
    const slender = Math.min(1, footprint / 900);
    return Math.round(min + (limit - min) * roll * (0.45 + 0.55 * slender));
  }
  if (styleName === 'brick') {
    const facesPark = block.district === 'residential'
      && Math.min(Math.abs(x - layout.park.minX), Math.abs(x - layout.park.maxX)) < 60;
    return facesPark ? 12 + Math.round(roll * 7) : Math.round(min + (max - min) * roll * roll);
  }
  return Math.round(min + (max - min) * roll);
}

function findFronts(polygon, buildArea) {
  const boundary = edges(buildArea);
  return edges(polygon).map((edge) => boundary.some((side) => {
    const limit = side.nx * side.a[0] + side.nz * side.a[1];
    const isOnSide = ([x, z]) => Math.abs(side.nx * x + side.nz * z - limit) < 0.05;
    return isOnSide(edge.a) && isOnSide(edge.b);
  }));
}

function addTier(building, bottom, top, y0, y1, options = {}) {
  building.tiers.push({ bottom, top, y0, y1, layer: building.layer, slant: 0, ...options });
}

/** Classic setback massing: wide base, stepped shoulders and a slim tower. */
function addDecoTiers(building, random) {
  const { height, floorHeight, groundHeight } = building;
  const steps = height > 90 ? random.int(3, 4) : random.int(2, 3);
  const shares = { 2: [0.72, 1], 3: [0.5, 0.8, 1], 4: [0.38, 0.62, 0.88, 1] }[steps];
  let polygon = building.base;
  let y = 0;
  shares.forEach((share, index) => {
    if (index > 0) {
      const next = inset(polygon, random.range(2.4, 4.6));
      if (next.length > 0 && area(next) > 130 && minimumWidth(next) > 9) polygon = next;
    }
    const floors = Math.round((height * share - groundHeight) / floorHeight);
    const top = index === shares.length - 1 ? height : groundHeight + floors * floorHeight;
    addTier(building, polygon, polygon, y, top);
    y = top;
  });
}

function addGlassTiers(building, random) {
  const { base, height, floorHeight, groundHeight } = building;
  const snap = (value) => groundHeight + Math.round((value - groundHeight) / floorHeight) * floorHeight;
  const podiumTop = snap(random.range(18, 34));
  const tower = inset(base, random.range(3, 6));
  const canInset = tower.length > 0 && minimumWidth(tower) > 18;
  const shaft = canInset ? tower : base;
  if (canInset) addTier(building, base, base, 0, podiumTop);
  const start = canInset ? podiumTop : 0;

  const shape = random.pick(['plain', 'taper', 'chamfer', 'stepped', 'slant']);
  if (shape === 'taper') {
    const top = shrink(shaft, random.range(0.62, 0.82));
    addTier(building, shaft, top, start, height);
  } else if (shape === 'chamfer') {
    addTier(building, chamfer(shaft, random.range(4, 9)), null, start, height);
  } else if (shape === 'stepped') {
    const middle = snap(height * random.range(0.55, 0.75));
    addTier(building, shaft, shaft, start, middle);
    const box = bounds(shaft);
    const cutX = box.minX + (box.maxX - box.minX) * random.range(0.35, 0.65);
    const upper = random.chance(0.5) ? clip(shaft, 1, 0, cutX) : clip(shaft, -1, 0, -cutX);
    addTier(building, upper.length > 0 && minimumWidth(upper) > 12 ? upper : shaft, null, middle, height);
  } else if (shape === 'slant') {
    addTier(building, shaft, shaft, start, height, { slant: random.range(10, 24) * (random.chance(0.5) ? 1 : -1) });
  } else {
    addTier(building, shaft, shaft, start, height);
  }
  for (const tier of building.tiers) tier.top ??= tier.bottom;
}

function shrink(polygon, factor) {
  const [cx, cz] = centroid(polygon);
  return polygon.map(([x, z]) => [cx + (x - cx) * factor, cz + (z - cz) * factor]);
}

function chamfer(polygon, size) {
  const [cx, cz] = centroid(polygon);
  let result = polygon;
  for (const [x, z] of polygon) {
    const length = Math.hypot(x - cx, z - cz);
    const nx = (x - cx) / length;
    const nz = (z - cz) / length;
    const next = clip(result, nx, nz, nx * x + nz * z - size);
    if (next.length > 0) result = next;
  }
  return result;
}

/** The main landmark: a stepped tower that turns octagonal. Landmarks.js adds its crown. */
function createSpire(block, config) {
  const style = config.buildings.styles.deco;
  const { base, tint } = { base: block.build, tint: 0xe6d6b4 };
  const [x, z] = centroid(base);
  const box = (halfX, halfZ) => rectangle(x - halfX, z - halfZ, x + halfX, z + halfZ);
  const octagon = (half) => chamfer(box(half, half), half * 0.414);
  const floor = style.floorHeight;
  const ground = config.buildings.groundFloorHeight * 2;
  const levels = [0, 8, 20, 34, 72, 86].map((floors) => ground + floors * floor);

  const building = {
    style: 'deco', district: 'spire', base, fronts: base.map(() => true), x, z,
    seed: 7, tint, layer: 'deco', bay: style.bay, floorHeight: floor, lit: 0.55, reflectivity: 0.16,
    groundHeight: ground, keepTiers: true, scaffold: 0, isSpire: true, height: levels[5], tiers: [],
  };
  addTier(building, base, base, 0, levels[1]);
  addTier(building, box(42, 26), box(42, 26), levels[1], levels[2]);
  addTier(building, box(27, 21), box(27, 21), levels[2], levels[3]);
  addTier(building, octagon(17), octagon(17), levels[3], levels[4]);
  addTier(building, octagon(13.5), octagon(13.5), levels[4], levels[5]);
  return building;
}

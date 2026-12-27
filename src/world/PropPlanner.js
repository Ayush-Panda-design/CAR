import { Random } from '../core/utils/random.js';
import { bounds, centroid, edges } from '../core/utils/polygon.js';
import { addTree } from './Park.js';

/** Chance that a free curb slot gets a tree. */
const TREE_CHANCE = {
  residential: 0.8, park: 0.95, village: 0.55, garment: 0.22, midtown: 0.16, financial: 0.16, spire: 0.3,
};
const SIDEWALK_Y = 0.15;

/** Places all street furniture. Every block edge is divided into slots, so props never overlap. */
export function planStreetProps(layout, graph, config, pools, seed) {
  for (const block of layout.blocks) {
    const random = Random.for(seed, 'props', block.id);
    if (block.kind === 'promenade') planPromenade(block, layout, config, pools, random);
    else edges(block.slab).forEach((edge) => planCurb(block, edge, config, pools, random));
  }
  planTrafficLights(graph, config, pools);
}

function planCurb(block, edge, config, pools, random) {
  const { slotSpacing, cornerClearance, lampSpacingSlots } = config.props;
  const usable = edge.length - cornerClearance * 2;
  if (usable < 2) return;
  const isAvenue = Math.abs(edge.nz) < 0.99;
  const facing = Math.atan2(edge.nx, edge.nz);
  const place = (along, inset) => [
    edge.a[0] + edge.dx * along - edge.nx * inset, edge.a[1] + edge.dz * along - edge.nz * inset,
  ];
  const add = (name, along, inset, options) => {
    const [x, z] = place(along, inset);
    pools.add(name, x, SIDEWALK_Y, z, facing, options);
  };

  if (random.chance(0.8)) add('trashCan', cornerClearance - 2, 0.9);
  const count = Math.floor(usable / slotSpacing) + 1;
  const start = cornerClearance + (usable - (count - 1) * slotSpacing) / 2;
  const hydrantSlot = random.int(1, Math.max(1, count - 2));
  const hasSubway = isAvenue && count > 6 && block.kind === 'block' && random.chance(0.14);
  const hasNewsstand = isAvenue && !hasSubway && count > 5 && random.chance(0.2);

  for (let slot = 0; slot < count; slot += 1) {
    const along = start + slot * slotSpacing;
    if (slot % lampSpacingSlots === 1) {
      add('lamp', along, 0.8);
      const [x, z] = place(along, -2.2);
      pools.add('lampPool', x, SIDEWALK_Y + 0.05, z, 0, { scale: [11, 1, 11] });
    } else if (hasSubway && slot === 2) {
      add('subway', along + 1.5, 1.7);
    } else if (hasNewsstand && slot === 2) {
      add('newsstand', along, 1.7);
    } else if (slot === hydrantSlot) {
      add('hydrant', along, 0.7);
    } else if (random.chance(TREE_CHANCE[block.district] ?? 0)) {
      add('treePit', along, 0.95);
      const [x, z] = place(along, 0.95);
      addTree(pools, x, SIDEWALK_Y, z, random, random.range(0.7, 1.05));
    } else if (isAvenue && random.chance(0.14)) {
      add('bench', along, 1);
    }
  }
}

/** Waterfront: railing, benches facing the water, lamps and a row of trees. */
function planPromenade(block, layout, config, pools, random) {
  const { land } = layout;
  const box = bounds(block.slab);
  const alongZ = box.maxZ - box.minZ > box.maxX - box.minX;
  const start = alongZ ? box.minZ : box.minX;
  const length = (alongZ ? box.maxZ : box.maxX) - start;
  const isLowSide = alongZ ? box.minX === land.minX : box.minZ === land.minZ;
  const shore = alongZ ? (isLowSide ? box.minX : box.maxX) : (isLowSide ? box.minZ : box.maxZ);
  const outward = isLowSide ? -1 : 1;
  const facing = alongZ ? (outward * Math.PI) / 2 : (outward > 0 ? 0 : Math.PI);
  const at = (along, inset) => (alongZ ? [shore - outward * inset, along] : [along, shore - outward * inset]);
  const depth = alongZ ? box.maxX - box.minX : box.maxZ - box.minZ;

  const addRow = (spacing, offset, visit) => {
    for (let along = start + offset; along < start + length - 1; along += spacing) visit(along);
  };
  addRow(4, 2, (along) => pools.add('railing', ...toPoint(at(along, 0.5)), facing));
  addRow(18, 9, (along) => pools.add('bench', ...toPoint(at(along, 3.4)), facing));
  addRow(27, 13.5, (along) => {
    const [x, z] = at(along, 6);
    pools.add('lamp', x, SIDEWALK_Y, z, facing);
    pools.add('lampPool', x, SIDEWALK_Y + 0.05, z, 0, { scale: [11, 1, 11] });
  });
  addRow(9, 4.5, (along) => {
    for (const inset of [10, depth - 5]) {
      if (!random.chance(0.75)) continue;
      const [x, z] = at(along + random.range(-1, 1), inset);
      addTree(pools, x, SIDEWALK_Y, z, random, random.range(0.8, 1.2));
      pools.add('treePit', x, SIDEWALK_Y, z, facing);
    }
  });
}

function toPoint([x, z]) {
  return [x, SIDEWALK_Y, z];
}

/** One signal for each road entering an intersection of three or more roads. */
function planTrafficLights(graph, config, pools) {
  for (const node of graph.nodes) {
    if (node.edges.length < 3) continue;
    const directions = node.edges.map((id) => graph.directionFrom(graph.edges[id], node.id));
    const isSquare = directions.every(([x, z]) => Math.abs(x * z) < 1e-6);
    node.edges.forEach((id, i) => {
      const edge = graph.edges[id];
      const [ox, oz] = directions[i];
      const half = config.roads[edge.road].carriageway / 2;
      // At square corners the signal stands beyond the crossing road. At slanted ones that
      // spot may be asphalt, so it stands at the near curb.
      const crossHalf = Math.max(...node.edges
        .filter((_, j) => Math.abs(directions[j][0] * oz - directions[j][1] * ox) > 0.5)
        .map((otherId) => config.roads[graph.edges[otherId].road].carriageway / 2));
      const setback = edge.a === node.id ? edge.setbackA : edge.setbackB;
      const along = isSquare ? -(crossHalf + 1.1) : setback + 1;
      // Traffic arrives along (-ox, -oz), so its right-hand side is (oz, -ox).
      const x = node.x + ox * along + oz * (half + 1);
      const z = node.z + oz * along - ox * (half + 1);
      const name = edge.road === 'street' ? 'trafficLightStop' : 'trafficLightGo';
      pools.add(name, x, SIDEWALK_Y, z, Math.atan2(ox, oz));
    });
  }
}

/** Stoops, fire escapes, scaffolding and everything on the roofs. */
export function planBuildingProps(buildings, config, pools, seed) {
  for (const building of buildings) {
    const random = Random.for(seed, 'details', building.id);
    const list = edges(building.base);
    const fronts = list.filter((_, i) => building.fronts[i]);

    if (building.style === 'brownstone') addStoop(building, fronts, pools);
    if (building.scaffold > 0) addScaffold(building, fronts, pools);
    else if (building.style === 'brick') addFireEscapes(building, fronts, pools, random);
    addRoofProps(building, config, pools, random);
  }
}

function addStoop(building, fronts, pools) {
  const front = fronts.find((edge) => Math.abs(edge.nz) > 0.9);
  if (!front) return;
  const along = front.length * (building.seed % 2 === 0 ? 0.27 : 0.73);
  pools.add(
    'stoop', front.a[0] + front.dx * along, SIDEWALK_Y - 0.02, front.a[1] + front.dz * along,
    Math.atan2(front.nx, front.nz), { color: building.tint, shade: 1.25 },
  );
}

function addScaffold(building, fronts, pools) {
  const front = fronts.reduce((best, edge) => (!best || edge.length > best.length ? edge : best), null);
  if (!front) return;
  const bays = Math.floor(front.length / 2.6);
  const margin = (front.length - bays * 2.6) / 2;
  for (let bay = 0; bay < bays; bay += 1) {
    const along = margin + (bay + 0.5) * 2.6;
    for (let level = 0; level < building.scaffold; level += 1) {
      pools.add(
        'scaffold', front.a[0] + front.dx * along, SIDEWALK_Y + level * 3, front.a[1] + front.dz * along,
        Math.atan2(front.nx, front.nz),
      );
    }
  }
}

function addFireEscapes(building, fronts, pools, random) {
  const floors = Math.round((building.height - building.groundHeight) / building.floorHeight);
  if (floors > 11) return;
  for (const front of fronts) {
    if (front.length < 12 || !random.chance(0.6)) continue;
    const columns = front.length > 24 ? 2 : 1;
    for (let column = 0; column < columns; column += 1) {
      const along = (front.length * (column + 0.5)) / columns;
      for (let floor = 0; floor < floors; floor += 1) {
        pools.add(
          'fireEscape', front.a[0] + front.dx * along, building.groundHeight + floor * building.floorHeight + 0.45,
          front.a[1] + front.dz * along, Math.atan2(front.nx, front.nz),
        );
      }
    }
  }
}

function addRoofProps(building, config, pools, random) {
  const roof = building.tiers.at(-1);
  if (roof.slant !== 0 || building.isSpire) return;
  const [cx, cz] = centroid(roof.top);
  const { minX, minZ, maxX, maxZ } = bounds(roof.top);
  const halfX = Math.max(0, (maxX - minX) / 2 - 3.2) * 0.75;
  const halfZ = Math.max(0, (maxZ - minZ) / 2 - 3.2) * 0.75;
  const y = roof.y1;
  /** Splits the roof into quarters and gives each item its own, so they do not collide. */
  const spot = (quarter) => {
    const sideX = quarter % 2 === 0 ? -1 : 1;
    const sideZ = quarter < 2 ? -1 : 1;
    return [cx + sideX * halfX * random.range(0.45, 0.9), y, cz + sideZ * halfZ * random.range(0.45, 0.9)];
  };

  const isMasonry = building.style === 'brick' || building.style === 'deco';
  if (isMasonry && building.height < 170 && Math.min(halfX, halfZ) > 1.5 && random.chance(config.buildings.waterTowerChance)) {
    pools.add('waterTower', ...spot(0), random.range(0, 1.5), { scale: Array(3).fill(random.range(0.95, 1.35)) });
  }
  const units = building.style === 'brownstone' ? Number(random.chance(0.25)) : random.int(1, 3);
  for (let i = 1; i <= units; i += 1) {
    const size = building.style === 'glass' ? 2 : random.range(0.8, 1.2);
    pools.add('acUnit', ...spot(i), random.pick([0, Math.PI / 2]), { scale: [size, size, size] });
  }
  if (building.height > 120 && random.chance(0.5)) {
    const size = random.range(1.2, 3.2);
    pools.add('antenna', cx, y, cz, 0, { scale: [size, size, size] });
  }
}

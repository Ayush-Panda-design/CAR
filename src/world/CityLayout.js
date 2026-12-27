import { area, centroid, clip, rectangle } from '../core/utils/polygon.js';

/**
 * Works out where everything goes, as plain data with no meshes. Roads, buildings, props,
 * colliders, the road graph and later the minimap are all built from this one description.
 *
 * Block fields:
 *   slab   raised sidewalk area, out to the curb
 *   build  area buildings may use (empty for parks and promenades)
 */
export function createCityLayout(config) {
  const { grid, roads, diagonal, plaza, park, shore, bridge, spire } = config;

  const avenues = Array.from({ length: grid.avenueCount }, (_, i) => grid.avenueStart + i * grid.avenueSpacing);
  const streets = Array.from({ length: grid.streetCount }, (_, i) => grid.streetStart + i * grid.streetSpacing);
  const west = avenues[0];
  const east = avenues.at(-1);
  const north = streets[0];
  const south = streets.at(-1);

  const layout = {
    avenues,
    streets,
    diagonal: createDiagonal(avenues, streets, diagonal, grid),
    plaza: { ...plaza, x: avenues[plaza.avenue], z: streets[plaza.street] },
    park: {
      ...park,
      minX: avenues[park.avenueFrom] + roads.avenue.width / 2,
      maxX: avenues[park.avenueTo] - roads.avenue.width / 2,
      minZ: streets[park.streetFrom] + roads.street.width / 2,
      maxZ: streets[park.streetTo] - roads.street.width / 2,
    },
    land: {
      minX: west - roads.avenue.carriageway / 2 - shore.promenadeWidth,
      maxX: east + roads.avenue.carriageway / 2 + shore.promenadeWidth,
      minZ: north - roads.street.carriageway / 2 - shore.northSouthPromenadeWidth,
      maxZ: south + roads.street.carriageway / 2 + shore.northSouthPromenadeWidth,
    },
    bridge: {
      ...bridge,
      z: streets[bridge.street],
      startX: east + roads.avenue.carriageway / 2,
      endX: bridge.farShoreX,
      halfWidth: roads.bridge.width / 2,
    },
    blocks: [],
  };

  for (let column = 0; column < avenues.length - 1; column += 1) {
    for (let row = 0; row < streets.length - 1; row += 1) {
      if (isInsidePark(park, column, row)) continue;
      layout.blocks.push(...createBlockPieces(layout, config, column, row));
    }
  }
  layout.blocks.push(createParkBlock(layout, config));
  layout.blocks.push(...createPromenades(layout, config));

  layout.spire = layout.blocks.find((block) => block.column === spire.column && block.row === spire.row);
  layout.spire.district = 'spire';
  return layout;
}

/** Height of the bridge deck above the street grid. Rises and falls in a gentle arc. */
export function getBridgeDeckHeight(bridge, x) {
  const t = (x - bridge.startX) / (bridge.endX - bridge.startX);
  if (t <= 0 || t >= 1) return 0;
  // Raised slightly above 1 so the deck starts level instead of with a sharp kink.
  return bridge.rise * Math.pow(4 * t * (1 - t), 1.15);
}

export function isInsidePark(park, column, row) {
  return column >= park.avenueFrom && column < park.avenueTo
    && row >= park.streetFrom && row < park.streetTo;
}

function createDiagonal(avenues, streets, settings, grid) {
  const stepX = grid.avenueSpacing / settings.streetsPerAvenue;
  const length = Math.hypot(stepX, grid.streetSpacing);
  const direction = [stepX / length, grid.streetSpacing / length];
  const origin = [avenues[settings.startAvenue], streets[settings.startStreet]];
  return {
    ...settings,
    origin,
    stepX,
    direction,
    normal: [direction[1], -direction[0]], // points east
    offset: direction[1] * origin[0] - direction[0] * origin[1],
  };
}

function createBlockPieces(layout, config, column, row) {
  const { avenues, streets, diagonal } = layout;
  const { roads } = config;
  const makeRectangle = (avenueHalf, streetHalf) => rectangle(
    avenues[column] + avenueHalf, streets[row] + streetHalf,
    avenues[column + 1] - avenueHalf, streets[row + 1] - streetHalf,
  );
  const slab = makeRectangle(roads.avenue.carriageway / 2, roads.street.carriageway / 2);
  const build = makeRectangle(roads.avenue.width / 2, roads.street.width / 2);

  const pieces = [];
  if (row < diagonal.startStreet) {
    pieces.push({ slab, build });
  } else {
    // Cut out the diagonal road, which can leave a piece on each side.
    const [nx, nz] = diagonal.normal;
    for (const side of [-1, 1]) {
      const cut = (polygon, halfWidth) => clip(
        polygon, -side * nx, -side * nz, -side * diagonal.offset - halfWidth,
      );
      const piece = {
        slab: cut(slab, roads.diagonal.carriageway / 2),
        build: cut(build, roads.diagonal.width / 2),
      };
      if (piece.slab.length > 0 && area(piece.slab) > 12) pieces.push(piece);
    }
  }

  return pieces.map((piece, index) => ({
    id: `${column}-${row}-${index}`,
    kind: 'block',
    column,
    row,
    slab: piece.slab,
    build: openUpPlaza(layout.plaza, piece.build),
    district: getDistrict(config, column, row),
  }));
}

/** Cuts building corners back around the crossing to form the open plaza. */
function openUpPlaza(plaza, build) {
  if (build.length === 0) return build;
  const [cx, cz] = centroid(build);
  if (Math.abs(cx - plaza.x) > 120 || Math.abs(cz - plaza.z) > 60) return build;
  const nx = -Math.sign(cx - plaza.x) * Math.SQRT1_2;
  const nz = -Math.sign(cz - plaza.z) * Math.SQRT1_2;
  return clip(build, nx, nz, nx * plaza.x + nz * plaza.z - plaza.openRadius);
}

function getDistrict(config, column, row) {
  const { park, grid } = config;
  const lastColumn = grid.avenueCount - 2;
  if (row < park.streetTo) return 'residential';
  if (row < park.streetTo + 7) {
    return column === 0 || column === lastColumn ? 'garment' : 'midtown';
  }
  if (row < park.streetTo + 10) return 'village';
  return column >= 2 && column < lastColumn ? 'financial' : 'village';
}

function createParkBlock(layout, config) {
  const { park, avenues, streets } = layout;
  const { roads } = config;
  return {
    id: 'park',
    kind: 'park',
    slab: rectangle(
      avenues[park.avenueFrom] + roads.avenue.carriageway / 2,
      streets[park.streetFrom] + roads.street.carriageway / 2,
      avenues[park.avenueTo] - roads.avenue.carriageway / 2,
      streets[park.streetTo] - roads.street.carriageway / 2,
    ),
    build: [],
    district: 'park',
  };
}

/** Waterfront walkways around the island, with a gap in the east where the bridge begins. */
function createPromenades(layout, config) {
  const { land, bridge, avenues, streets } = layout;
  const innerX = config.roads.avenue.carriageway / 2;
  const innerZ = config.roads.street.carriageway / 2;
  const westX = avenues[0] - innerX;
  const eastX = avenues.at(-1) + innerX;
  const slabs = {
    west: rectangle(land.minX, land.minZ, westX, land.maxZ),
    eastNorth: rectangle(eastX, land.minZ, land.maxX, bridge.z - bridge.halfWidth),
    eastSouth: rectangle(eastX, bridge.z + bridge.halfWidth, land.maxX, land.maxZ),
    north: rectangle(westX, land.minZ, eastX, streets[0] - innerZ),
    south: rectangle(westX, streets.at(-1) + innerZ, eastX, land.maxZ),
  };
  return Object.entries(slabs).map(([name, slab]) => ({
    id: `promenade-${name}`, kind: 'promenade', slab, build: [], district: 'waterfront',
  }));
}

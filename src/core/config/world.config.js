export const worldConfig = {
  /** The same seed always produces the same city. */
  seed: 1811,

  /** Neon signs on shop fronts: share of fronts that carry one, and how bright they are. */
  neon: { share: 0.14, plazaShare: 0.7, dayBrightness: 0.55, nightBrightness: 2.6 },

  /** Metres. X runs west to east and Z runs north to south. */
  grid: {
    avenueStart: -480,
    avenueSpacing: 160,
    avenueCount: 7,
    streetStart: -1000,
    streetSpacing: 80,
    streetCount: 26,
  },

  /**
   * width: the whole right of way, including both sidewalks.
   * carriageway: the asphalt between the curbs.
   */
  roads: {
    avenue: { width: 30, carriageway: 18, lanesPerDirection: 2, laneWidth: 3.5, speedLimit: 15 },
    street: { width: 18, carriageway: 10, lanesPerDirection: 1, laneWidth: 3.6, speedLimit: 11 },
    diagonal: { width: 26, carriageway: 16, lanesPerDirection: 2, laneWidth: 3.4, speedLimit: 13 },
    bridge: { width: 22, carriageway: 16, lanesPerDirection: 2, laneWidth: 3.5, speedLimit: 18 },
  },
  curb: { height: 0.15, rimWidth: 0.3, cornerRadius: 3.5, cornerSegments: 5 },

  /** The diagonal starts at a grid corner and crosses one avenue every `streetsPerAvenue` streets. */
  diagonal: { startAvenue: 0, startStreet: 6, streetsPerAvenue: 4 },

  plaza: {
    avenue: 2,
    street: 14,
    openRadius: 46, // m from the crossing to the chamfered building fronts
    billboardRadius: 175, // m within which facades carry billboards
    glowRadius: 95, // m
    glowColor: 0xff9ad0,
    glowStrength: 0.65, // how strongly the billboards light their surroundings
    adDuration: 7, // s each advert stays up
    dayBrightness: 1.15,
    nightBrightness: 1.25,
  },

  /** Bounded by these avenue and street indices. */
  park: {
    avenueFrom: 2,
    avenueTo: 4,
    streetFrom: 1,
    streetTo: 11,
    maskPixelsPerMeter: 3,
    treeAttempts: 15000,
    treeSpacing: 5,
    pond: { x: 38, z: -372, radiusX: 66, radiusZ: 44 },
    lawns: [
      { x: -12, z: -610, radiusX: 62, radiusZ: 92 },
      { x: -62, z: -236, radiusX: 46, radiusZ: 40 },
      { x: 30, z: -806, radiusX: 55, radiusZ: 44 },
    ],
  },

  spire: { column: 3, row: 15 },

  shore: {
    promenadeWidth: 26, // m beyond the outer curbs
    northSouthPromenadeWidth: 25,
    waterLevel: -2.6,
    wallDepth: 6,
  },

  bridge: {
    street: 20,
    farShoreX: 1250,
    rise: 17, // m of deck height at mid-span
    towerFractions: [0.28, 0.72], // position along the bridge
    towerHeight: 98,
    cableSag: 0.84, // share of the cable height lost at mid-span
    hangerSpacing: 12,
  },

  backdrop: { westShoreX: -1450, depth: 260, buildingsPerShore: 150 },

  buildings: {
    chunkSize: 200, // m
    groundFloorHeight: 4.8, // m, for shops and lobbies
    minLotArea: 85, // m^2, smaller leftovers stay open paving
    scaffoldChance: 0.07,
    waterTowerChance: 0.6,
    styles: {
      brownstone: {
        layer: 'brownstone', bay: 2.2, floorHeight: 3.5, floors: [4, 6], lit: 0.42, reflectivity: 0.1,
        tints: [0x9a7460, 0x8a6654, 0xab8670, 0xbda088, 0x80604f, 0xc9b59e, 0xa56a58],
      },
      brick: {
        layer: 'brick', altLayer: 'brickArched', bay: 2.9, floorHeight: 3.3, floors: [6, 13], lit: 0.4, reflectivity: 0.1,
        tints: [0xb0705d, 0x9c6352, 0xc08469, 0xc9a083, 0xdaccb6, 0x90675b, 0xc2ad98],
      },
      deco: {
        layer: 'deco', altLayer: 'limestone', bay: 3, floorHeight: 3.7, floors: [15, 42], lit: 0.38, reflectivity: 0.14,
        tints: [0xd8c9ab, 0xc7b697, 0xb7a68c, 0xcfc6b8, 0xa99a88, 0xc4a581],
      },
      glass: {
        layer: 'curtainWall', altLayer: 'glassFins', bay: 3, floorHeight: 3.9, floors: [40, 100], lit: 0.46, reflectivity: 0.5,
        tints: [0x9fb4c2, 0x6f8797, 0xaec3bf, 0x8b98a8, 0x5d6b78, 0xb8b2a6],
      },
    },
  },

  props: {
    cellSize: 100, // m
    alwaysVisibleRadius: 75, // m around the camera kept loaded so shadows do not vanish
    lampSpacingSlots: 4,
    slotSpacing: 6.6,
    cornerClearance: 8,
    /** Metres at the Medium preset. Presets scale these. */
    drawDistance: {
      lamp: 420, parkLamp: 260, lampPool: 520, trafficLightGo: 260, trafficLightStop: 260, hydrant: 110, trashCan: 130, bench: 140,
      newsstand: 240, subway: 260, scaffold: 260, treePit: 100, stoop: 190, fireEscape: 210,
      waterTower: 1100, acUnit: 380, antenna: 900, railing: 260, parkWall: 420, rock: 420,
      treeNear: 95, treeFar: 1300,
    },
  },

  colliders: {
    cellSize: 100, // m
    activeCells: 1, // cells kept active on each side of the player's cell
  },
};

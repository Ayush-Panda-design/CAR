import * as THREE from 'three';
import { lerp } from '../core/utils/math.js';

const STATION_STEP = 0.07; // m between cross-sections of the body
const ARCH_GAP = 0.075; // m between tire and wheel arch

/**
 * Builds a car body into a GeometryBag. The origin is on the ground, midway between the
 * axles, and the nose points to -Z.
 */
export function buildBody(bag, car) {
  const sample = createProfileSampler(car.body.profile);
  buildShell(bag, car, sample);
  buildCabin(bag, car, sample);
  buildDetails(bag, car, sample);
  if (car.body.taxi) buildTaxiTrim(bag, car, sample);
  return lampAnchors(car);
}

/** Where the lamps and exhaust pipes are, for the glows, beams and puffs. */
function lampAnchors(car) {
  const { width } = car.dimensions;
  const [noseZ, noseShare, noseDeck] = car.body.profile[0];
  const [tailZ, tailShare, tailDeck, , tailSill] = car.body.profile.at(-1);
  const noseHalf = (noseShare * width) / 2;
  const tailHalf = (tailShare * width) / 2;
  const pair = (x, y, z) => [new THREE.Vector3(-x, y, z), new THREE.Vector3(x, y, z)];
  return {
    head: pair(noseHalf - 0.22, noseDeck - 0.09, noseZ - 0.05),
    tail: pair(tailHalf - 0.23, tailDeck - 0.12, tailZ + 0.05),
    frontIndicators: pair(noseHalf - 0.17, noseDeck - 0.19, noseZ - 0.05),
    rearIndicators: pair(tailHalf - 0.14, tailDeck - 0.21, tailZ + 0.05),
    exhausts: pair(tailHalf - 0.3, tailSill + 0.04, tailZ + 0.07),
  };
}

/** Interpolates [z, widthShare, deck, shoulder, sill] rows at any z. */
export function createProfileSampler(profile) {
  return (z) => {
    let next = profile.findIndex((row) => row[0] >= z);
    if (next < 0) next = profile.length - 1;
    const b = profile[next];
    const a = profile[Math.max(0, next - 1)];
    const t = b[0] === a[0] ? 0 : THREE.MathUtils.clamp((z - a[0]) / (b[0] - a[0]), 0, 1);
    const [, share, deck, shoulder, sill] = a.map((value, i) => lerp(value, b[i], t));
    return { share, deck, shoulder, sill };
  };
}

/** The painted lower body: cross-sections from nose to tail, with wheel wells cut into them. */
function buildShell(bag, car, sample) {
  const { width, wheelbase, wheelRadius, trackFront, wheelWidth } = car.dimensions;
  const { profile, cabin } = car.body;
  const start = profile[0][0];
  const end = profile.at(-1)[0];
  const archRadius = wheelRadius + ARCH_GAP;

  const stations = new Set(profile.map(([z]) => z));
  for (let z = start; z < end; z += STATION_STEP) stations.add(z);
  for (const axle of [-wheelbase / 2, wheelbase / 2]) {
    for (const edge of [-archRadius, -archRadius * 0.93, archRadius * 0.93, archRadius]) stations.add(axle + edge);
  }
  const zs = [...stations].filter((z) => z >= start && z <= end).sort((a, b) => a - b);

  const inner = trackFront / 2 - wheelWidth / 2 - 0.05;
  const rings = zs.map((z) => {
    const { share, deck, shoulder, sill } = sample(z);
    const half = (share * width) / 2;
    let side = sill;
    for (const axle of [-wheelbase / 2, wheelbase / 2]) {
      const offset = Math.abs(z - axle);
      if (offset < archRadius) side = Math.max(side, wheelRadius + Math.sqrt(archRadius ** 2 - offset ** 2));
    }
    const shoulderY = Math.max(shoulder, side + 0.025);
    const right = [
      [0, sill],
      [Math.min(inner, half - 0.05), sill],
      [Math.min(inner, half - 0.05), side],
      [half * 0.97, side],
      [half, Math.max(lerp(side, shoulder, 0.45), side + 0.012)],
      [half * 0.985, shoulderY],
      [half * 0.91, Math.max(deck - 0.02, shoulderY + 0.012)],
      [half * 0.8, Math.max(deck, shoulderY + 0.024)],
      [0, Math.max(deck + 0.025, shoulderY + 0.03)],
    ];
    const left = right.slice(1, -1).reverse().map(([x, y]) => [-x, y]);
    return [...right, ...left].map(([x, y]) => [x, y, z]);
  });

  const count = rings[0].length;
  const paint = [];
  const interior = [];
  for (let i = 0; i < rings.length - 1; i += 1) {
    const inCabin = zs[i] >= cabin.windshieldBase && zs[i + 1] <= cabin.rearBase;
    for (let j = 0; j < count; j += 1) {
      const k = (j + 1) % count;
      const a = rings[i][j];
      const b = rings[i][k];
      const c = rings[i + 1][j];
      const d = rings[i + 1][k];
      // Under the glass the deck is dark trim, so the windows do not show paint inside.
      const target = inCabin && (j === 7 || j === 8) ? interior : paint;
      target.push(...a, ...b, ...c, ...b, ...d, ...c);
    }
  }
  const cap = (ring, flip) => {
    const center = [0, (ring[0][1] + ring[8][1]) / 2, ring[0][2]];
    for (let j = 0; j < count; j += 1) {
      const a = ring[j];
      const b = ring[(j + 1) % count];
      paint.push(...center, ...(flip ? b : a), ...(flip ? a : b));
    }
  };
  cap(rings[0], true);
  cap(rings.at(-1), false);

  for (const [key, positions] of [['paint', paint], ['interior', interior]]) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    bag.add(key, geometry);
  }
}

/** Glass, roof, pillars and seats. */
function buildCabin(bag, car, sample) {
  const { width, height } = car.dimensions;
  const { windshieldBase, windshieldTop, roofEnd, rearBase, beltWidth, roofWidth, pillars } = car.body.cabin;
  const belt = (beltWidth * width) / 2;
  const roof = (roofWidth * width) / 2;
  const frontY = sample(windshieldBase).deck;
  const rearY = sample(rearBase).deck;
  const top = height - 0.035;
  /** Half width of the cabin at a height. */
  const halfAt = (y, base) => lerp(belt, roof, (y - base) / (top - base));

  bag.face('glass', [[-belt, frontY, windshieldBase], [belt, frontY, windshieldBase], [roof, top, windshieldTop], [-roof, top, windshieldTop]], [0, 1, -1]);
  bag.face('glass', [[-belt, rearY, rearBase], [belt, rearY, rearBase], [roof, top, roofEnd], [-roof, top, roofEnd]], [0, 1, 1]);
  for (const side of [-1, 1]) {
    bag.face('glass', [
      [side * belt, frontY, windshieldBase], [side * roof, top, windshieldTop],
      [side * roof, top, roofEnd], [side * belt, rearY, rearBase],
    ], [side, 0, 0]);
    bag.beam('paint', [side * belt, frontY, windshieldBase], [side * roof, top, windshieldTop], 0.07);
    bag.beam('paint', [side * belt, rearY, rearBase], [side * roof, top, roofEnd], 0.11);
    bag.beam('paint', [side * roof, top, windshieldTop], [side * roof, top, roofEnd], 0.07);
    bag.beam('trim', [side * belt, frontY, windshieldBase], [side * belt, rearY, rearBase], 0.035);
    for (const z of pillars) {
      const base = sample(z).deck;
      bag.beam('trim', [side * halfAt(base, base), base, z], [side * roof, top, z], 0.075);
    }
  }
  const middle = (windshieldTop + roofEnd) / 2;
  for (const [z0, y0, z1, y1] of [[windshieldTop, top, middle, height], [middle, height, roofEnd, top]]) {
    bag.face('paint', [[-roof - 0.035, y0, z0], [roof + 0.035, y0, z0], [roof + 0.035, y1, z1], [-roof - 0.035, y1, z1]], [0, 1, 0]);
    bag.face('interior', [[-roof, y0 - 0.02, z0], [roof, y0 - 0.02, z0], [roof, y1 - 0.02, z1], [-roof, y1 - 0.02, z1]], [0, -1, 0]);
  }
  bag.beam('paint', [-roof, top, windshieldTop], [roof, top, windshieldTop], 0.065);
  bag.beam('paint', [-roof, top, roofEnd], [roof, top, roofEnd], 0.065);

  // Seats and dashboard seen through the glass.
  const seatHeight = Math.min(0.34, height - frontY - 0.12);
  for (const x of [-0.36, 0.36]) {
    bag.box('interior', 0.44, seatHeight, 0.16, x, frontY + seatHeight / 2, windshieldTop + 0.42);
    bag.box('interior', 0.2, 0.12, 0.1, x, frontY + seatHeight + 0.04, windshieldTop + 0.45);
  }
  bag.box('interior', belt * 1.8, 0.06, 0.3, 0, frontY + 0.02, windshieldBase + 0.28);
}

/** Lights, grille, mirrors, bumpers and other small parts. */
function buildDetails(bag, car, sample) {
  const { width } = car.dimensions;
  const { profile, cabin, spoiler } = car.body;
  const nose = profile[0];
  const tail = profile.at(-1);
  const noseHalf = (nose[1] * width) / 2;
  const tailHalf = (tail[1] * width) / 2;
  const [noseZ, , noseDeck, , noseSill] = nose;
  const [tailZ, , tailDeck, , tailSill] = tail;

  for (const side of [-1, 1]) {
    bag.box('headlight', 0.34, 0.085, 0.05, side * (noseHalf - 0.22), noseDeck - 0.09, noseZ - 0.012);
    bag.box('trim', 0.4, 0.13, 0.04, side * (noseHalf - 0.22), noseDeck - 0.092, noseZ - 0.004);
    bag.box('taillight', 0.38, 0.09, 0.05, side * (tailHalf - 0.23), tailDeck - 0.12, tailZ + 0.012);
    const indicator = side < 0 ? 'indicatorLeft' : 'indicatorRight';
    bag.box(indicator, 0.22, 0.045, 0.05, side * (noseHalf - 0.17), noseDeck - 0.19, noseZ - 0.016);
    bag.box(indicator, 0.17, 0.05, 0.05, side * (tailHalf - 0.14), tailDeck - 0.21, tailZ + 0.016);
    bag.box('reverseLight', 0.12, 0.05, 0.05, side * (tailHalf - 0.5), tailDeck - 0.22, tailZ + 0.012);
    bag.add('chrome', new THREE.CylinderGeometry(0.055, 0.055, 0.14, 12).rotateX(Math.PI / 2)
      .translate(side * (tailHalf - 0.3), tailSill + 0.04, tailZ));

    const mirrorZ = cabin.windshieldBase + 0.14;
    const { deck, share } = sample(mirrorZ);
    const edge = (share * width) / 2;
    bag.beam('trim', [side * (edge - 0.12), deck, mirrorZ], [side * (edge + 0.08), deck + 0.07, mirrorZ], 0.035);
    bag.box('paint', 0.2, 0.11, 0.12, side * (edge + 0.14), deck + 0.09, mirrorZ);
    bag.box('chrome', 0.17, 0.085, 0.01, side * (edge + 0.14), deck + 0.09, mirrorZ + 0.063);

    bag.box(indicator, 0.012, 0.035, 0.09, side * (edge + 0.245), deck + 0.09, mirrorZ);

    // Door seams and handles.
    for (const z of [cabin.windshieldBase + 0.08, cabin.pillars[0] + 0.02]) {
      const at = sample(z);
      bag.box('trim', 0.008, at.shoulder - at.sill - 0.08, 0.014, side * ((at.share * width) / 2 + 0.001), (at.shoulder + at.sill) / 2 + 0.02, z);
    }
    const handle = sample(cabin.pillars[0] - 0.22);
    bag.box('chrome', 0.03, 0.03, 0.15, side * ((handle.share * width) / 2 + 0.006), handle.shoulder - 0.07, cabin.pillars[0] - 0.22);
    // Side skirt.
    bag.box('trim', 0.05, 0.08, car.dimensions.wheelbase - car.dimensions.wheelRadius * 2 - 0.22, side * (width / 2 - 0.05), sample(0).sill + 0.04, 0);
  }

  bag.box('trim', noseHalf * 0.9, 0.16, 0.05, 0, noseSill + 0.14, noseZ - 0.004);
  bag.box('chrome', noseHalf * 0.92, 0.022, 0.05, 0, noseSill + 0.23, noseZ - 0.01);
  bag.box('trim', noseHalf * 1.75, 0.09, 0.14, 0, noseSill + 0.01, noseZ + 0.05);
  bag.box('trim', tailHalf * 1.8, 0.13, 0.12, 0, tailSill, tailZ - 0.04);
  bag.box('plate', 0.34, 0.12, 0.02, 0, tailDeck - 0.24, tailZ + 0.008);
  bag.box('plate', 0.32, 0.11, 0.02, 0, noseSill + 0.14, noseZ - 0.032);

  if (spoiler) {
    const z = tailZ - 0.14;
    const y = sample(z).deck;
    for (const side of [-1, 1]) bag.box('trim', 0.06, 0.12, 0.08, side * 0.55, y + 0.05, z);
    bag.box('paint', tailHalf * 2 - 0.12, 0.035, 0.26, 0, y + 0.125, z + 0.04);
  }
}

/** Roof sign and the checked stripe along the doors. */
function buildTaxiTrim(bag, car, sample) {
  const { width, height } = car.dimensions;
  const { windshieldTop, roofEnd } = car.body.cabin;
  const z = lerp(windshieldTop, roofEnd, 0.42);
  bag.box('trim', 0.66, 0.04, 0.26, 0, height + 0.012, z);
  bag.box('sign', 0.62, 0.19, 0.22, 0, height + 0.125, z);

  const size = 0.085;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 24; i += 1) {
      const at = z - 1.2 + i * size;
      const { share, sill, shoulder } = sample(at);
      const y = lerp(sill, shoulder, 0.62) + (i % 2) * size;
      bag.box('trim', 0.008, size, size, side * ((share * width) / 2 + 0.002), y, at);
    }
  }
}

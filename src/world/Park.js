import * as THREE from 'three';
import { Random } from '../core/utils/random.js';
import { createCanvas, createNoise } from './proceduralTextures.js';

const GROUND_Y = 0.17;
const DRIVE_WIDTH = 7.5; // m
const PATH_WIDTH = 3.6;
const PATH_STEP = 3;
const LEAF_COLORS = [0x5d7f35, 0x6d8c3b, 0x4f7434, 0x83963c, 0xb58a2c, 0xc46f2a, 0xa9482a, 0xd0a43a];
const LEAF_WEIGHTS = [5, 5, 4, 3, 2, 1.6, 1, 1.4];

/**
 * Plans the park and paints its ground. Paths, pond and lawns go into a mask canvas. The
 * ground shader draws from the mask, and tree placement reads it to keep them clear.
 */
export class Park {
  constructor(park, materials, seed) {
    this.park = park;
    this.width = park.maxX - park.minX;
    this.depth = park.maxZ - park.minZ;
    this.centerX = (park.minX + park.maxX) / 2;
    this.centerZ = (park.minZ + park.maxZ) / 2;
    this.random = Random.for(seed, 'park');

    this.pondOutline = this.createPondOutline();
    this.drive = this.createDrive();
    this.paths = this.createPaths();
    this.paintMask();
    this.group = this.createMeshes(materials);
  }

  createPondOutline() {
    const { x, z, radiusX, radiusZ } = this.park.pond;
    return Array.from({ length: 72 }, (_, i) => {
      const angle = (i / 72) * Math.PI * 2;
      const wobble = 1 + 0.16 * Math.sin(angle * 3 + 0.8) + 0.09 * Math.sin(angle * 5 + 2.1);
      return [x + Math.cos(angle) * radiusX * wobble, z + Math.sin(angle) * radiusZ * wobble];
    });
  }

  /** Loop road around the park. */
  createDrive() {
    const points = [];
    for (let i = 0; i < 28; i += 1) {
      const angle = (i / 28) * Math.PI * 2;
      // The low power squares the ellipse off, so the loop follows the park's edges.
      const squash = (value) => Math.sign(value) * Math.pow(Math.abs(value), 0.55);
      const wobble = Math.sin(angle * 5) * 7;
      points.push(new THREE.Vector3(
        this.centerX + squash(Math.cos(angle)) * (this.width / 2 - 24 + wobble * 0.5), 0,
        this.centerZ + squash(Math.sin(angle)) * (this.depth / 2 - 28 + wobble),
      ));
    }
    return samplePath(new THREE.CatmullRomCurve3(points, true));
  }

  /** Winding walks that cross the park between its gates. */
  createPaths() {
    const { park, random } = this;
    const paths = [];
    const count = 9;
    for (let i = 0; i < count; i += 1) {
      const startZ = park.minZ + (this.depth * (i + 0.5)) / count;
      const endZ = THREE.MathUtils.clamp(startZ + random.range(-110, 110), park.minZ + 20, park.maxZ - 20);
      paths.push(this.windingPath([park.minX, startZ], [park.maxX, endZ], 26));
    }
    for (const x of [-52, 48]) {
      paths.push(this.windingPath([x, park.minZ], [x + random.range(-30, 30), park.maxZ], 34));
    }
    const { x, z, radiusX, radiusZ } = park.pond;
    const shore = this.pondOutline.filter((_, i) => i % 6 === 0).map(([px, pz]) => new THREE.Vector3(
      x + (px - x) * (1 + 9 / radiusX), 0, z + (pz - z) * (1 + 9 / radiusZ),
    ));
    paths.push(samplePath(new THREE.CatmullRomCurve3(shore, true)));
    return paths;
  }

  windingPath(from, to, swing) {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const count = Math.max(4, Math.round(length / 55));
    const nx = -(to[1] - from[1]) / length;
    const nz = (to[0] - from[0]) / length;
    const points = [];
    for (let i = 0; i <= count; i += 1) {
      const t = i / count;
      const offset = i === 0 || i === count ? 0 : this.random.range(-swing, swing);
      const x = from[0] + (to[0] - from[0]) * t + nx * offset;
      const z = from[1] + (to[1] - from[1]) * t + nz * offset;
      points.push(new THREE.Vector3(...this.pushOutOfPond(x, z)));
    }
    return samplePath(new THREE.CatmullRomCurve3(points)).map(([x, z]) => {
      const [px, , pz] = this.pushOutOfPond(x, z);
      return [px, pz];
    });
  }

  pushOutOfPond(x, z) {
    const { pond } = this.park;
    const dx = (x - pond.x) / (pond.radiusX * 1.32);
    const dz = (z - pond.z) / (pond.radiusZ * 1.42);
    const distance = Math.hypot(dx, dz);
    if (distance >= 1 || distance === 0) return [x, 0, z];
    return [pond.x + (x - pond.x) / distance, 0, pond.z + (z - pond.z) / distance];
  }

  /** Red marks paths, green marks the pond and its bank, and blue marks open lawns. */
  paintMask() {
    const scale = this.park.maskPixelsPerMeter;
    const canvas = createCanvas(Math.round(this.width * scale), Math.round(this.depth * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const toX = (x) => (x - this.park.minX) * scale;
    const toY = (z) => (z - this.park.minZ) * scale;
    context.fillStyle = '#000';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.globalCompositeOperation = 'lighter';

    context.filter = 'blur(12px)';
    context.fillStyle = '#00f';
    for (const lawn of this.park.lawns) {
      context.beginPath();
      context.ellipse(toX(lawn.x), toY(lawn.z), lawn.radiusX * scale, lawn.radiusZ * scale, 0, 0, Math.PI * 2);
      context.fill();
    }

    context.filter = 'blur(4px)';
    context.fillStyle = '#0f0';
    context.beginPath();
    this.pondOutline.forEach(([x, z]) => context.lineTo(toX(x), toY(z)));
    context.fill();

    context.filter = 'blur(1px)';
    context.strokeStyle = '#f00';
    context.lineCap = 'round';
    context.lineJoin = 'round';
    const stroke = (points, width) => {
      context.lineWidth = width * scale;
      context.beginPath();
      points.forEach(([x, z]) => context.lineTo(toX(x), toY(z)));
      context.stroke();
    };
    stroke(this.drive, DRIVE_WIDTH);
    for (const path of this.paths) stroke(path, PATH_WIDTH);

    this.mask = { canvas, data: context.getImageData(0, 0, canvas.width, canvas.height).data, scale };
  }

  /** Mask channels at a point, 0 to 255, or null outside the park. */
  sampleMask(x, z) {
    const { canvas, data, scale } = this.mask;
    const px = Math.floor((x - this.park.minX) * scale);
    const py = Math.floor((z - this.park.minZ) * scale);
    if (px < 0 || py < 0 || px >= canvas.width || py >= canvas.height) return null;
    const i = (py * canvas.width + px) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  }

  createMeshes(materials) {
    const group = new THREE.Group();
    group.name = 'Park';

    const maskTexture = new THREE.CanvasTexture(this.mask.canvas);
    maskTexture.anisotropy = 4;
    this.maskTexture = maskTexture;
    this.material = materials.patch(new THREE.MeshLambertMaterial({ map: materials.textures.grass }), {
      name: 'park',
      uniforms: { uParkMask: { value: maskTexture } },
      vertexPars: 'attribute vec2 aMaskUv; varying vec2 vMaskUv;',
      vertexMain: 'vMaskUv = aMaskUv;',
      fragmentPars: 'uniform sampler2D uParkMask; varying vec2 vMaskUv;',
      color: /* glsl */ `
        vec3 parkMask = texture2D(uParkMask, vMaskUv).rgb;
        vec3 groundNoise = texture2D(uNoise, vWorldPos.xz * 0.017).rgb;
        float ragged = (texture2D(uNoise, vWorldPos.xz * 0.19).g - 0.5) * 0.35;
        vec3 meadow = diffuseColor.rgb * mix(vec3(0.62, 0.7, 0.5), vec3(1.15, 1.0, 0.7), groundNoise.r);
        vec3 lawn = diffuseColor.rgb * vec3(1.05, 1.28, 0.8);
        diffuseColor.rgb = mix(meadow, lawn, smoothstep(0.35, 0.65, parkMask.b + ragged * 0.4));
        // Worn earth beside the paths and a sandy bank around the pond.
        vec3 earth = vec3(0.23, 0.165, 0.1) * (0.8 + groundNoise.g * 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, earth, smoothstep(0.1, 0.5, parkMask.r + ragged));
        diffuseColor.rgb = mix(diffuseColor.rgb, earth * 1.25, smoothstep(0.1, 0.45, parkMask.g + ragged * 0.5));
        vec3 paving = vec3(0.36, 0.33, 0.29) * (0.8 + 0.4 * texture2D(uNoise, vWorldPos.xz * 0.4).b);
        diffuseColor.rgb = mix(diffuseColor.rgb, paving, smoothstep(0.5, 0.62, parkMask.r));
      `,
    });

    const ground = new THREE.PlaneGeometry(this.width, this.depth);
    ground.rotateX(-Math.PI / 2);
    ground.translate(this.centerX, GROUND_Y, this.centerZ);
    ground.setAttribute('aMaskUv', ground.attributes.uv.clone());
    ground.attributes.uv.array.set(Array.from({ length: 8 }, (_, i) => ground.attributes.position.array[Math.floor(i / 2) * 3 + (i % 2) * 2] / 9));
    const groundMesh = new THREE.Mesh(ground, this.material);
    groundMesh.name = 'ParkGround';
    groundMesh.receiveShadow = true;

    const shape = new THREE.Shape(this.pondOutline.map(([x, z]) => new THREE.Vector2(x, -z)));
    const water = new THREE.ShapeGeometry(shape);
    water.rotateX(-Math.PI / 2);
    water.translate(0, GROUND_Y + 0.05, 0);
    const pond = new THREE.Mesh(water, materials.water);
    pond.name = 'Pond';

    group.add(groundMesh, pond);
    return group;
  }

  /** Adds trees, rocks, lamps, benches and the perimeter wall to the instance pools. */
  plantInstances(pools, colliders) {
    const { park, random } = this;
    const clusters = createNoise(128, 7, 3, 77);
    const occupied = new Map();
    const cellOf = (value) => Math.floor(value / park.treeSpacing);
    const isTaken = (x, z) => {
      for (let i = -1; i <= 1; i += 1) {
        for (let j = -1; j <= 1; j += 1) {
          const other = occupied.get(`${cellOf(x) + i},${cellOf(z) + j}`);
          if (other && Math.hypot(other[0] - x, other[1] - z) < park.treeSpacing) return true;
        }
      }
      return false;
    };

    for (let attempt = 0; attempt < park.treeAttempts; attempt += 1) {
      const x = random.range(park.minX + 4, park.maxX - 4);
      const z = random.range(park.minZ + 4, park.maxZ - 4);
      const density = clusters[(Math.floor(z) & 127) * 128 + (Math.floor(x) & 127)];
      const [path, pond, lawn] = this.sampleMask(x, z);
      const sides = [[2.6, 0], [-2.6, 0], [0, 2.6], [0, -2.6]];
      const nearPath = path > 20 || sides.some(([dx, dz]) => (this.sampleMask(x + dx, z + dz)?.[0] ?? 0) > 90);
      if (nearPath || pond > 8 || lawn > 90 || density < random.range(0.28, 0.52) || isTaken(x, z)) continue;
      occupied.set(`${cellOf(x)},${cellOf(z)}`, [x, z]);
      if (random.chance(0.03)) {
        pools.add('rock', x, GROUND_Y - 0.4, z, random.range(0, 6.3), { scale: [random.range(1.5, 4), random.range(0.9, 2), random.range(1.5, 3.4)] });
      } else {
        addTree(pools, x, GROUND_Y, z, random, random.range(1, 1.75));
      }
    }

    this.addAlongPath(pools, this.drive, 26, DRIVE_WIDTH / 2 + 0.9, true);
    this.paths.forEach((path) => this.addAlongPath(pools, path, 30, PATH_WIDTH / 2 + 0.7, false));
    this.addWall(pools, colliders);
  }

  addAlongPath(pools, points, spacing, offset, isDrive) {
    let travelled = spacing / 2;
    let index = 0;
    for (let i = 1; i < points.length; i += 1) {
      const [ax, az] = points[i - 1];
      const [bx, bz] = points[i];
      const length = Math.hypot(bx - ax, bz - az);
      travelled += length;
      if (travelled < spacing || length === 0) continue;
      travelled = 0;
      index += 1;
      const side = index % 2 === 0 ? 1 : -1;
      const nx = (-(bz - az) / length) * side;
      const nz = ((bx - ax) / length) * side;
      const x = bx + nx * offset;
      const z = bz + nz * offset;
      const mask = this.sampleMask(x, z);
      if (!mask || mask[0] > 60 || mask[1] > 20) continue;
      const facing = Math.atan2(-nx, -nz); // towards the path
      pools.add('parkLamp', x, GROUND_Y, z, facing);
      pools.add('lampPool', x, GROUND_Y + 0.04, z, 0, { scale: [6, 1, 6] });
      if (index % (isDrive ? 1 : 2) === 0) {
        const along = 3.2;
        const benchX = x + ((bx - ax) / length) * along;
        const benchZ = z + ((bz - az) / length) * along;
        const benchMask = this.sampleMask(benchX, benchZ);
        if (benchMask && benchMask[0] < 90 && benchMask[1] < 20) pools.add('bench', benchX, GROUND_Y, benchZ, facing);
      }
    }
  }

  /** Low stone wall with openings where paths meet the street. */
  addWall(pools, colliders) {
    const { minX, minZ, maxX, maxZ } = this.park;
    const segment = 4;
    const sides = [
      { from: [minX, minZ], to: [maxX, minZ], angle: 0 },
      { from: [minX, maxZ], to: [maxX, maxZ], angle: 0 },
      { from: [minX, minZ], to: [minX, maxZ], angle: Math.PI / 2 },
      { from: [maxX, minZ], to: [maxX, maxZ], angle: Math.PI / 2 },
    ];
    for (const { from, to, angle } of sides) {
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
      const count = Math.round(length / segment);
      for (let i = 0; i < count; i += 1) {
        const t = (i + 0.5) / count;
        const x = from[0] + (to[0] - from[0]) * t;
        const z = from[1] + (to[1] - from[1]) * t;
        const inwardX = x + Math.sign(this.centerX - x) * (angle === 0 ? 0 : 1);
        const inwardZ = z + Math.sign(this.centerZ - z) * (angle === 0 ? 1 : 0);
        if ((this.sampleMask(inwardX, inwardZ)?.[0] ?? 0) > 40) continue;
        pools.add('parkWall', x, 0.15, z, angle);
        colliders.push({ type: 'box', x, y: 0.65, z, hx: angle === 0 ? 2 : 0.25, hy: 0.5, hz: angle === 0 ? 0.25 : 2 });
      }
    }
  }

  dispose() {
    this.maskTexture.dispose();
    this.material.dispose();
  }
}

/** Adds one tree, with the leaf colour picked from an early-autumn mix. */
export function addTree(pools, x, y, z, random, scale) {
  const total = LEAF_WEIGHTS.reduce((sum, weight) => sum + weight, 0);
  let roll = random.next() * total;
  const index = LEAF_WEIGHTS.findIndex((weight) => {
    roll -= weight;
    return roll < 0;
  });
  const stretch = random.range(0.9, 1.15);
  pools.add('tree', x, y, z, random.range(0, Math.PI * 2), {
    scale: [scale, scale * stretch, scale],
    color: LEAF_COLORS[Math.max(index, 0)],
    shade: random.range(0.85, 1.15),
  });
}

function samplePath(curve) {
  return curve.getSpacedPoints(Math.ceil(curve.getLength() / PATH_STEP)).map((point) => [point.x, point.z]);
}

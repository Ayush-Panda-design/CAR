import * as THREE from 'three';
import { edges } from '../core/utils/polygon.js';
import { Random } from '../core/utils/random.js';
import { horizonFog } from './materials.js';

// Invented shop words only, so nothing belongs to a real business.
const SIGNS = [
  ['PIZZA', '#ff4a3d'], ['DINER', '#35d6ff'], ['JAZZ', '#c86bff'], ['HOTEL', '#ffb32e'],
  ['BOOKS', '#57ff9a'], ['NOODLE', '#ff5fb0'], ['CAFE', '#ffe066'], ['RECORDS', '#4d8dff'],
];
const CELL_WIDTH = 128;
const CELL_HEIGHT = 512;

/** Upright neon signs that stick out from shop fronts, all in one mesh. */
export class NeonSigns {
  constructor({ buildings, plaza, uniforms, settings, seed, anisotropy }) {
    this.texture = createAtlas(anisotropy);
    const random = Random.for(seed, 'neon');
    const data = { positions: [], uvs: [], signs: [], indices: [] };

    for (const building of buildings) {
      if (building.tiers[0].y1 < 9) continue;
      edges(building.base).forEach((edge, i) => {
        if (!building.fronts[i] || edge.length < 9) return;
        const x = (edge.a[0] + edge.b[0]) / 2;
        const z = (edge.a[1] + edge.b[1]) / 2;
        // Many more signs round the plaza.
        const near = Math.hypot(x - plaza.x, z - plaza.z) < plaza.billboardRadius * 1.6;
        if (!random.chance(near ? settings.plazaShare : settings.share)) return;
        this.addSign(data, edge, random.range(2.5, edge.length - 2.5), random);
      });
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(data.uvs, 2));
    geometry.setAttribute('aSign', new THREE.Float32BufferAttribute(data.signs, 1));
    geometry.setIndex(data.indices);
    this.mesh = new THREE.Mesh(geometry, createMaterial(this.texture, uniforms, settings));
    this.mesh.name = 'NeonSigns';
  }

  addSign(data, edge, along, random) {
    const { a, dx, dz, nx, nz } = edge;
    const word = random.int(0, SIGNS.length - 1);
    const height = random.range(2.8, 3.8);
    const width = height * 0.3;
    const bottom = random.range(3.9, 4.6);
    const phase = random.next();
    // The sign stands out from the wall, so it reads along the street from both sides.
    for (const side of [1, -1]) {
      const shift = side * 0.04;
      const point = (out, y) => [a[0] + dx * (along + shift) + nx * out, y, a[1] + dz * (along + shift) + nz * out];
      // Seen from this side, the text must run left to right.
      const [left, right] = side * (nx * dz - nz * dx) > 0 ? [0.2, 0.2 + width] : [0.2 + width, 0.2];
      const first = data.positions.length / 3;
      data.positions.push(...point(left, bottom), ...point(right, bottom), ...point(right, bottom + height), ...point(left, bottom + height));
      const u0 = word / SIGNS.length;
      const u1 = (word + 1) / SIGNS.length;
      data.uvs.push(u0, 0, u1, 0, u1, 1, u0, 1);
      for (let i = 0; i < 4; i += 1) data.signs.push(phase);
      data.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  }

  dispose() {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

function createMaterial(texture, shared, settings) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: texture },
      uTime: shared.uTime,
      uNight: shared.uNight,
      uSkyHorizon: shared.uSkyHorizon,
      uFogNear: shared.uFogNear,
      uFogFar: shared.uFogFar,
      uFogDensity: shared.uFogDensity,
      uBrightness: { value: new THREE.Vector2(settings.dayBrightness, settings.nightBrightness) },
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aSign;
      varying vec2 vUv;
      varying float vSign;
      varying float vDepth;
      void main() {
        vUv = uv;
        vSign = aSign;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vDepth = -view.z;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uTime;
      uniform float uNight;
      uniform vec2 uBrightness;
      uniform vec3 uSkyHorizon;
      uniform float uFogNear;
      uniform float uFogFar;
      varying vec2 vUv;
      varying float vSign;
      varying float vDepth;
      ${horizonFog}

      void main() {
        vec3 color = texture2D(uMap, vUv).rgb;
        // A few tubes are faulty and stutter.
        float faulty = step(0.86, vSign);
        float flicker = 1.0 - faulty * 0.6 * step(0.62, fract(sin(floor(uTime * 9.0 + vSign * 40.0) * 78.2) * 437.5));
        color *= mix(uBrightness.x, uBrightness.y, uNight) * flicker;
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb = applyHorizonFog(gl_FragColor.rgb, uSkyHorizon, fogAmount(vDepth, uFogNear, uFogFar));
      }
    `,
  });
}

/** One upright panel per word, side by side. */
function createAtlas(anisotropy) {
  const canvas = document.createElement('canvas');
  canvas.width = CELL_WIDTH * SIGNS.length;
  canvas.height = CELL_HEIGHT;
  const context = canvas.getContext('2d');
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  SIGNS.forEach(([word, color], i) => {
    const left = i * CELL_WIDTH;
    context.shadowBlur = 0;
    context.fillStyle = '#14141a';
    context.fillRect(left, 0, CELL_WIDTH, CELL_HEIGHT);
    context.shadowColor = color;
    context.shadowBlur = 16;
    context.strokeStyle = color;
    context.lineWidth = 5;
    context.strokeRect(left + 14, 14, CELL_WIDTH - 28, CELL_HEIGHT - 28);
    const step = (CELL_HEIGHT - 70) / word.length;
    context.font = `bold ${Math.min(84, step * 0.95)}px "Arial Narrow", Arial, sans-serif`;
    context.fillStyle = color;
    [...word].forEach((letter, j) => {
      const y = 35 + step * (j + 0.5);
      context.fillText(letter, left + CELL_WIDTH / 2, y);
      context.fillText(letter, left + CELL_WIDTH / 2, y);
    });
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

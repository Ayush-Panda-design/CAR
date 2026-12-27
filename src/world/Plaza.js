import * as THREE from 'three';
import { edges } from '../core/utils/polygon.js';
import { Random } from '../core/utils/random.js';
import { createAdTexture, TALL_AD_COUNT, WIDE_AD_COUNT } from './billboardAds.js';
import { horizonFog } from './materials.js';
import { MeshWriter } from './MeshWriter.js';

const FRAME_COLOR = 0x22262b;
const GAP = 1; // m between neighbouring screens
const STANDOFF = 1.1; // m between the wall and the screen
const KIND = { wide: 0, tall: 1, ticker: 2 };

/** Animated billboards on every facade that faces the plaza. */
export class Plaza {
  constructor(plaza, buildings, materials, seed, anisotropy) {
    this.plaza = plaza;
    this.texture = createAdTexture(anisotropy);
    this.random = Random.for(seed, 'plaza');
    this.screens = { positions: [], uvs: [], ads: [], indices: [] };
    this.frames = new MeshWriter();
    this.screenCount = 0;

    for (const building of buildings) this.dressBuilding(building);

    this.material = this.createMaterial(materials.uniforms);
    this.group = new THREE.Group();
    this.group.name = 'Plaza';
    const screens = new THREE.Mesh(this.buildScreens(), this.material);
    screens.name = 'Billboards';
    this.group.add(screens, new THREE.Mesh(this.frames.build(), materials.props));
  }

  dressBuilding(building) {
    const { plaza, random } = this;
    const maxHeight = building.tiers[0].y1;
    edges(building.base).forEach((edge, i) => {
      if (!building.fronts[i] || edge.length < 8) return;
      const toPlazaX = plaza.x - (edge.a[0] + edge.b[0]) / 2;
      const toPlazaZ = plaza.z - (edge.a[1] + edge.b[1]) / 2;
      const distance = Math.hypot(toPlazaX, toPlazaZ);
      const facing = (edge.nx * toPlazaX + edge.nz * toPlazaZ) / distance;
      if (distance > plaza.billboardRadius || facing < 0.12) return;

      const closeness = 1 - distance / plaza.billboardRadius;
      const ceiling = Math.min(maxHeight - 1.5, 18 + closeness * 62);
      let bottom = 6.4;
      if (closeness > 0.35) {
        this.addScreen(edge, 0.4, edge.length - 0.8, bottom, 2.1, KIND.ticker);
        bottom += 3;
      }
      this.fillWall(edge, bottom, ceiling, 0.45 + closeness * 0.7, random);
    });
  }

  /** Covers a wall with columns of screens in mixed sizes. */
  fillWall(edge, bottom, ceiling, density, random) {
    const usable = edge.length - 1;
    const columns = Math.max(1, Math.round(usable / random.range(11, 17)));
    const width = usable / columns;
    for (let column = 0; column < columns; column += 1) {
      let y = bottom;
      while (y < ceiling - 4) {
        const isTall = random.chance(0.35);
        const height = Math.min(ceiling - y, isTall ? width * random.range(1.4, 2) : width * random.range(0.45, 0.7));
        if (height < 3) break;
        if (random.chance(density)) {
          this.addScreen(edge, 0.5 + column * width + GAP / 2, width - GAP, y, height, height > width * 1.1 ? KIND.tall : KIND.wide);
        }
        y += height + GAP;
      }
    }
  }

  addScreen(edge, along, width, y, height, kind) {
    const { a, dx, dz, nx, nz } = edge;
    const { positions, uvs, ads, indices } = this.screens;
    const point = (distance, py) => [a[0] + dx * distance + nx * STANDOFF, py, a[1] + dz * distance + nz * STANDOFF];
    const first = positions.length / 3;
    // Stepping by three keeps neighbouring screens on different adverts.
    this.screenCount += 1;
    const start = this.screenCount * 3;
    const phase = this.random.next();
    // Tickers repeat by length, so their text keeps the same size on every wall.
    const uScale = kind === KIND.ticker ? width / (height * 8) : 1;
    positions.push(...point(along, y), ...point(along + width, y), ...point(along + width, y + height), ...point(along, y + height));
    uvs.push(0, 0, uScale, 0, uScale, 1, 0, 1);
    for (let i = 0; i < 4; i += 1) ads.push(kind, start, phase, height);
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);

    const [mx, , mz] = point(along + width / 2, y);
    this.frames.box(
      mx - nx * (STANDOFF / 2 + 0.05), y - 0.3, mz - nz * (STANDOFF / 2 + 0.05),
      width + 0.5, height + 0.6, STANDOFF - 0.05, FRAME_COLOR, { angle: Math.atan2(nx, nz) },
    );
  }

  buildScreens() {
    const { positions, uvs, ads, indices } = this.screens;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('aAd', new THREE.Float32BufferAttribute(ads, 4));
    geometry.setIndex(indices);
    return geometry;
  }

  createMaterial(shared) {
    const { adDuration, dayBrightness, nightBrightness } = this.plaza;
    return new THREE.ShaderMaterial({
      uniforms: {
        uAds: { value: this.texture },
        uTime: shared.uTime,
        uNight: shared.uNight,
        uSkyHorizon: shared.uSkyHorizon,
        uFogNear: shared.uFogNear,
        uFogFar: shared.uFogFar,
        uFogDensity: shared.uFogDensity,
        uDuration: { value: adDuration },
        uBrightness: { value: new THREE.Vector2(dayBrightness, nightBrightness) },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aAd; // kind, first advert, phase, height in metres
        varying vec2 vUv;
        varying vec4 vAd;
        varying float vDepth;
        void main() {
          vUv = uv;
          vAd = aAd;
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          vDepth = -view.z;
          gl_Position = projectionMatrix * view;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform mediump sampler2DArray uAds;
        uniform float uTime;
        uniform float uNight;
        uniform float uDuration;
        uniform vec2 uBrightness;
        uniform vec3 uSkyHorizon;
        uniform float uFogNear;
        uniform float uFogFar;
        varying vec2 vUv;
        varying vec4 vAd;
        varying float vDepth;
        ${horizonFog}

        vec3 getAd(float number, vec2 uv, float t) {
          bool isTall = vAd.x > 0.5;
          float count = isTall ? ${TALL_AD_COUNT}.0 : ${WIDE_AD_COUNT}.0;
          float layer = mod(number, count) + (isTall ? ${WIDE_AD_COUNT}.0 : 0.0);
          // Slow zoom so that no screen ever looks like a still picture.
          vec2 zoomed = (uv - 0.5) * (0.97 - 0.05 * sin(t * 3.14159)) + 0.5;
          vec3 color = textureGrad(uAds, vec3(zoomed, layer), dFdx(uv), dFdy(uv)).rgb;
          float sheen = smoothstep(0.12, 0.0, abs(uv.x + uv.y * 0.35 - fract(t * 0.9) * 2.4 + 0.5));
          return color + sheen * 0.22;
        }

        void main() {
          vec3 color;
          if (vAd.x > 1.5) {
            float position = vUv.x + uTime * 0.045 + vAd.y;
            float row = mod(floor(position), ${8}.0);
            vec2 uv = vec2(fract(position), 1.0 - (row + 1.0 - vUv.y) / 8.0);
            color = textureGrad(uAds, vec3(uv, ${WIDE_AD_COUNT + TALL_AD_COUNT}.0), dFdx(vUv) * vec2(1.0, 0.125), dFdy(vUv) * vec2(1.0, 0.125)).rgb * 1.3;
          } else {
            float clock = uTime / uDuration + vAd.z;
            float number = floor(clock) + vAd.y;
            float t = fract(clock);
            // Three kinds of transition between one advert and the next.
            float change = smoothstep(0.88, 1.0, t);
            float style = mod(number + floor(vAd.z * 9.0), 3.0);
            float wipe = style < 0.5 ? vUv.x : (style < 1.5 ? 1.0 - vUv.y : fract(vUv.y * 8.0) * 0.6 + vUv.x * 0.4);
            color = wipe < change ? getAd(number + 1.0, vUv, 0.0) : getAd(number, vUv, t);
          }

          // LED dots, visible only from close by.
          vec2 dots = vec2(vUv.x * vAd.w * 2.0, vUv.y * vAd.w) * 9.0;
          float pixel = max(fwidth(dots.x), fwidth(dots.y));
          vec2 cell = abs(fract(dots) - 0.5);
          float grid = 1.0 - 0.5 * smoothstep(0.25, 0.5, max(cell.x, cell.y));
          color *= mix(grid, 0.85, smoothstep(0.25, 0.8, pixel));

          gl_FragColor = vec4(color * mix(uBrightness.x, uBrightness.y, uNight), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.rgb = applyHorizonFog(gl_FragColor.rgb, uSkyHorizon, fogAmount(vDepth, uFogNear, uFogFar));
        }
      `,
    });
  }

  dispose() {
    this.texture.dispose();
    this.material.dispose();
    this.group.traverse((object) => object.geometry?.dispose());
  }
}

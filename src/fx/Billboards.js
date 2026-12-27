import * as THREE from 'three';
import { horizonFog } from '../world/materials.js';

/** Stride of each per-instance attribute. */
const ATTRIBUTES = { aCenter: 3, aShape: 4, aColor: 3, aStreak: 3 };

/**
 * Many camera-facing quads drawn in one call. Instance data lives in fixed arrays, so
 * filling it every frame allocates nothing.
 */
export class BillboardBatch {
  constructor(capacity, material) {
    this.capacity = capacity;
    this.count = 0;
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.attributes = {};
    for (const [name, size] of Object.entries(ATTRIBUTES)) {
      const attribute = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
      attribute.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, attribute);
      this.attributes[name] = attribute;
    }
    this.ranges = Object.keys(ATTRIBUTES).map((name) => ({ attribute: this.attributes[name], range: { start: 0, count: 0 } }));
    geometry.instanceCount = 0;
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
  }

  /** Fills one slot. size in m, floor is the ground height the quad fades into. */
  write(i, x, y, z, size, rotation, alpha, floor, color, streakX = 0, streakY = 0, streakZ = 0) {
    const { aCenter, aShape, aColor, aStreak } = this.attributes;
    aCenter.array[i * 3] = x;
    aCenter.array[i * 3 + 1] = y;
    aCenter.array[i * 3 + 2] = z;
    aShape.array[i * 4] = size;
    aShape.array[i * 4 + 1] = rotation;
    aShape.array[i * 4 + 2] = alpha;
    aShape.array[i * 4 + 3] = floor;
    aColor.array[i * 3] = color.r;
    aColor.array[i * 3 + 1] = color.g;
    aColor.array[i * 3 + 2] = color.b;
    aStreak.array[i * 3] = streakX;
    aStreak.array[i * 3 + 1] = streakY;
    aStreak.array[i * 3 + 2] = streakZ;
  }

  /** Sends the first `count` slots to the graphics card and draws them. */
  commit(count) {
    this.count = count;
    this.mesh.geometry.instanceCount = count;
    this.mesh.visible = count > 0;
    if (count === 0) return;
    for (const { attribute, range } of this.ranges) {
      range.count = count * attribute.itemSize;
      attribute.updateRanges.length = 0;
      attribute.updateRanges.push(range);
      attribute.needsUpdate = true;
    }
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

const STATE = 14; // numbers per particle

/** A billboard batch whose particles move, grow and fade. Full pools skip new particles. */
export class ParticlePool extends BillboardBatch {
  constructor(capacity, material, wind) {
    super(capacity, material);
    this.wind = wind;
    this.alive = 0;
    this.limit = capacity;
    // x, y, z, vx, vy, vz, age, life, rotation, spin, floor, strength, size, random
    this.state = new Float32Array(capacity * STATE);
    this.specs = new Array(capacity).fill(null);
  }

  /** Caps how many particles may live at once, for the graphics presets. */
  setShare(share) {
    this.limit = Math.floor(this.capacity * share);
  }

  /**
   * spec: { life, size, endSize, opacity, color, drag, gravity, windShare, streak, solid }
   * floor: ground height under the particle. strength scales its opacity.
   */
  emit(spec, x, y, z, vx, vy, vz, floor, strength = 1) {
    if (this.alive >= this.limit) return;
    const i = this.alive * STATE;
    const s = this.state;
    const random = Math.random();
    s[i] = x;
    s[i + 1] = y;
    s[i + 2] = z;
    s[i + 3] = vx;
    s[i + 4] = vy;
    s[i + 5] = vz;
    s[i + 6] = 0;
    s[i + 7] = spec.life * (0.75 + random * 0.5);
    s[i + 8] = random * Math.PI * 2;
    s[i + 9] = (random - 0.5) * 0.9;
    s[i + 10] = floor;
    s[i + 11] = strength;
    s[i + 12] = 0.8 + Math.random() * 0.4;
    this.specs[this.alive] = spec;
    this.alive += 1;
  }

  update(dt) {
    const s = this.state;
    let index = 0;
    while (index < this.alive) {
      const i = index * STATE;
      const spec = this.specs[index];
      s[i + 6] += dt;
      if (s[i + 6] >= s[i + 7]) {
        // The last particle takes the free slot.
        this.alive -= 1;
        s.copyWithin(i, this.alive * STATE, this.alive * STATE + STATE);
        this.specs[index] = this.specs[this.alive];
        continue;
      }
      const drag = Math.exp(-spec.drag * dt);
      const wind = spec.windShare * (1 - drag);
      s[i + 3] = s[i + 3] * drag + this.wind.x * wind;
      s[i + 4] = s[i + 4] * drag - spec.gravity * dt;
      s[i + 5] = s[i + 5] * drag + this.wind.z * wind;
      s[i] += s[i + 3] * dt;
      s[i + 1] += s[i + 4] * dt;
      s[i + 2] += s[i + 5] * dt;
      if (spec.gravity > 0 && s[i + 1] < s[i + 10] + 0.02) {
        // Sparks skip off the road.
        s[i + 1] = s[i + 10] + 0.02;
        s[i + 4] *= -0.35;
      }
      s[i + 8] += s[i + 9] * dt;

      const t = s[i + 6] / s[i + 7];
      const size = (spec.size + (spec.endSize - spec.size) * Math.sqrt(t)) * s[i + 12];
      // Puffs fade in and thin out; sparks stay bright until they are nearly spent.
      const fade = spec.solid ? Math.min(1, (1 - t) * 2.5) : Math.min(1, t * 8) * (1 - t) * (1 - t * 0.4);
      this.write(
        index, s[i], s[i + 1], s[i + 2], size, s[i + 8], spec.opacity * fade * s[i + 11], s[i + 10], spec.color,
        s[i + 3] * spec.streak, s[i + 4] * spec.streak, s[i + 5] * spec.streak,
      );
      index += 1;
    }
    this.commit(this.alive);
  }
}

const vertexShader = /* glsl */ `
  attribute vec3 aCenter;
  attribute vec4 aShape;   // size, rotation, alpha, floor height
  attribute vec3 aColor;
  attribute vec3 aStreak;  // how far a streak reaches behind its particle
  uniform float uPull;
  uniform highp sampler2DShadow uCityShadowMap;
  uniform mat4 uCityShadowMatrix;
  varying vec2 vUv;
  varying vec4 vColor;
  varying vec3 vWorld;
  varying vec3 vShape;     // size, floor height, random
  varying float vSun;
  varying float vDepth;

  void main() {
    vec4 view = viewMatrix * vec4(aCenter, 1.0);
    #ifdef STREAK
      vec2 along = (viewMatrix * vec4(aStreak, 0.0)).xy;
      float reach = length(along);
      along = reach > 0.0001 ? along / reach : vec2(0.0, 1.0);
      view.xy += vec2(along.y, -along.x) * position.x * aShape.x + along * position.y * (aShape.x + reach);
    #else
      float c = cos(aShape.y);
      float s = sin(aShape.y);
      view.xy += mat2(c, s, -s, c) * position.xy * aShape.x;
    #endif
    view.xyz -= normalize(view.xyz) * uPull;

    vUv = position.xy + 0.5;
    vColor = vec4(aColor, aShape.z);
    vShape = vec3(aShape.x, aShape.w, fract(aShape.y * 1.73));
    vWorld = cameraPosition + (vec4(view.xyz, 0.0) * viewMatrix).xyz;
    vDepth = -view.z;
    vSun = 1.0;
    vec3 shadowPoint = (uCityShadowMatrix * vec4(aCenter, 1.0)).xyz;
    if (all(greaterThan(shadowPoint, vec3(0.0))) && all(lessThan(shadowPoint, vec3(1.0)))) {
      vSun = texture(uCityShadowMap, shadowPoint);
    }
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uNoise;
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyHorizon;
  uniform float uNight;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform vec3 uGlowPosition;
  uniform vec3 uGlowColor;
  varying vec2 vUv;
  varying vec4 vColor;
  varying vec3 vWorld;
  varying vec3 vShape;
  varying float vSun;
  varying float vDepth;
  ${horizonFog}

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = dot(p, p);
    float alpha = vColor.a;
    vec3 color = vColor.rgb;
    #ifdef LIT
      // A ragged round puff, shaded as if it were a ball.
      vec2 noise = texture2D(uNoise, vUv * 0.55 + vShape.z * 7.0).rg;
      alpha *= smoothstep(1.0, 0.05, r + (noise.r - 0.5) * 1.5) * (0.65 + 0.7 * noise.g);
      // Fades into the ground, and before it can fill the whole screen.
      alpha *= smoothstep(-0.02, max(0.08, vShape.x * 0.3), vWorld.y - vShape.y);
      alpha *= smoothstep(0.6, 3.0, vDepth);
      vec3 normal = vec3(p, sqrt(max(0.0, 1.0 - r)));
      vec3 sun = (viewMatrix * vec4(uSunDirection, 0.0)).xyz;
      float wrapped = clamp(dot(normal, sun) * 0.5 + 0.5, 0.0, 1.0);
      vec3 light = mix(uSkyHorizon, uSkyZenith, 0.35) * (0.75 + 0.35 * p.y)
        + uSunColor * wrapped * (0.25 + 0.75 * vSun) * 1.1
        + vec3(0.09, 0.08, 0.07) * uNight;
      float near = max(0.0, 1.0 - distance(vWorld, uGlowPosition) / 3.5);
      light += uGlowColor * near * near;
      color *= light;
    #else
      #ifdef STREAK
        alpha *= smoothstep(1.0, 0.2, abs(p.x)) * smoothstep(1.0, 0.5, abs(p.y));
      #else
        alpha *= pow(max(0.0, 1.0 - r), 2.2);
      #endif
    #endif
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(color, min(alpha, 1.0));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    float fog = fogAmount(vDepth, uFogNear, uFogFar);
    #ifdef ADDITIVE
      #ifndef NO_FOG
        gl_FragColor.a *= 1.0 - fog;
      #endif
    #else
      gl_FragColor.rgb = applyHorizonFog(gl_FragColor.rgb, uSkyHorizon, fog);
    #endif
  }
`;

/**
 * uniforms: the city's shared uniforms. glow: { uGlowPosition, uGlowColor }, a lamp that
 * tints nearby puffs. lit puffs are shaded by sun and sky; additive quads only add light.
 */
export function createBillboardMaterial(uniforms, glow, { lit = false, additive = false, streak = false, pull = 0, fog = true } = {}) {
  const defines = {};
  if (lit) defines.LIT = '';
  if (additive) defines.ADDITIVE = '';
  if (streak) defines.STREAK = '';
  if (!fog) defines.NO_FOG = '';
  return new THREE.ShaderMaterial({
    name: 'billboards',
    uniforms: { ...uniforms, ...glow, uPull: { value: pull } },
    defines,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

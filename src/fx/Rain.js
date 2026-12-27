import * as THREE from 'three';
import { horizonFog } from '../world/materials.js';

const MAX_DROPS = 16000;
const MAX_SPLASHES = 1600;

/**
 * Rain drawn entirely on the graphics card: streaks in a box that follows the camera, and
 * rings where drops land. Nothing is updated per drop.
 */
export class Rain {
  constructor(settings, scene, uniforms) {
    this.settings = settings;
    this.dropLimit = MAX_DROPS;
    this.splashLimit = MAX_SPLASHES;
    this.lastCamera = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.splash = { value: new THREE.Vector2() };
    this.shared = {
      uCameraVelocity: { value: new THREE.Vector3() },
      uFall: { value: new THREE.Vector3() },
      uBox: { value: new THREE.Vector2() },
      uSize: { value: new THREE.Vector2() },
      uOpacity: { value: 0 },
      uHeadPosition: { value: new THREE.Vector3() },
      uHeadDirection: { value: new THREE.Vector3(0, 0, -1) },
      uHead: { value: 0 },
    };
    const material = (vertexShader, fragmentShader) => new THREE.ShaderMaterial({
      uniforms: { ...uniforms, ...this.shared, uSplash: this.splash }, vertexShader, fragmentShader, transparent: true, depthWrite: false,
    });
    this.streaks = createInstances(MAX_DROPS, [-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], material(streakVertex, streakFragment));
    this.splashes = createInstances(MAX_SPLASHES, [-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], material(splashVertex, splashFragment));
    this.streaks.renderOrder = 6;
    this.splashes.renderOrder = 3;
    scene.add(this.streaks, this.splashes);
  }

  setLimits(drops, splashes) {
    this.dropLimit = Math.min(drops, MAX_DROPS);
    this.splashLimit = Math.min(splashes, MAX_SPLASHES);
  }

  /** amount: rain from 0 to 1. head: the car's headlights, or null when they are off. */
  update(dt, camera, amount, head) {
    const { settings, shared } = this;
    const visible = amount > 0.01;
    this.streaks.visible = visible;
    this.splashes.visible = visible;
    // A jump of the camera is a cut, not speed.
    if (dt > 0) {
      this.velocity.subVectors(camera.position, this.lastCamera).divideScalar(dt);
      if (this.velocity.length() > 90) this.velocity.set(0, 0, 0);
      shared.uCameraVelocity.value.lerp(this.velocity, Math.min(1, dt * 6));
    }
    this.lastCamera.copy(camera.position);
    if (!visible) return;

    this.streaks.geometry.instanceCount = Math.round(this.dropLimit * amount);
    this.splashes.geometry.instanceCount = Math.round(this.splashLimit * amount);
    shared.uFall.value.set(settings.windX, -settings.speed, settings.windZ);
    shared.uBox.value.set(settings.radius, settings.height);
    shared.uSize.value.set(settings.length, settings.width);
    shared.uOpacity.value = settings.opacity;
    shared.uHead.value = head ? 1 : 0;
    if (head) {
      shared.uHeadPosition.value.copy(head.position);
      shared.uHeadDirection.value.copy(head.direction);
    }
    this.splash.value.set(settings.splashRadius, settings.splashOpacity);
  }

  dispose() {
    for (const mesh of [this.streaks, this.splashes]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}

function createInstances(count, corners, material) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
  geometry.setIndex([0, 2, 1, 0, 3, 2]);
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < seeds.length; i += 1) seeds[i] = Math.random();
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
  geometry.instanceCount = 0;
  const mesh = new THREE.Mesh(geometry, material);
  material.side = THREE.DoubleSide;
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}

const streakVertex = /* glsl */ `
  attribute vec3 aSeed;
  uniform float uTime;
  uniform vec3 uFall;
  uniform vec3 uCameraVelocity;
  uniform vec2 uBox;   // half width, height
  uniform vec2 uSize;  // length, width
  uniform vec3 uHeadPosition;
  uniform vec3 uHeadDirection;
  uniform float uHead;
  varying vec3 vShade; // across, along, fade
  varying float vBeam;
  varying float vDepth;

  void main() {
    vec3 box = vec3(uBox.x * 2.0, uBox.y, uBox.x * 2.0);
    vec3 corner = cameraPosition - vec3(uBox.x, uBox.y * 0.45, uBox.x);
    vec3 drop = corner + mod(aSeed * box + uFall * uTime * (0.85 + 0.3 * aSeed.x) - corner, box);
    // Seen from a moving car, drops slant and stretch.
    vec3 apparent = uFall - uCameraVelocity * 0.7;
    vec3 axis = apparent * (uSize.x / length(uFall));
    vec3 toCamera = cameraPosition - drop;
    vec3 across = normalize(cross(axis, toCamera)) * uSize.y;
    vec3 world = drop - axis * position.y + across * position.x;

    vec3 fromHead = drop - uHeadPosition;
    float reach = length(fromHead);
    float cone = smoothstep(0.75, 0.95, dot(fromHead / max(reach, 0.01), uHeadDirection));
    vBeam = uHead * cone * max(0.0, 1.0 - reach / 30.0);
    vShade = vec3(position.x * 2.0, position.y, smoothstep(0.5, 3.0, length(toCamera)));
    vec4 view = viewMatrix * vec4(world, 1.0);
    vDepth = -view.z;
    gl_Position = projectionMatrix * view;
  }
`;

const streakFragment = /* glsl */ `
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyZenith;
  uniform float uOpacity;
  uniform float uNight;
  varying vec3 vShade;
  varying float vBeam;
  varying float vDepth;

  void main() {
    float alpha = uOpacity * vShade.z * (1.0 - abs(vShade.x)) * sin(vShade.y * 3.14159);
    alpha *= 1.0 - smoothstep(14.0, 30.0, vDepth);
    vec3 color = (uSkyHorizon + uSkyZenith) * 0.7 + vec3(0.16, 0.17, 0.2) * (0.4 + uNight)
      + vec3(1.4, 1.2, 0.9) * vBeam;
    alpha *= 1.0 + vBeam * 1.6;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(color, min(alpha, 1.0));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const splashVertex = /* glsl */ `
  attribute vec3 aSeed;
  uniform float uTime;
  uniform vec2 uSplash; // radius, opacity
  varying vec3 vRing;   // x, z, age
  varying float vDepth;

  vec2 hash22(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xx + q.yz) * q.zy);
  }

  void main() {
    float cycle = uTime * (2.0 + aSeed.z) + aSeed.z * 31.0;
    float age = fract(cycle);
    vec2 box = vec2(uSplash.x * 2.0);
    vec2 corner = cameraPosition.xz - uSplash.x;
    // Each new ring of a drop lands somewhere else.
    vec2 place = corner + mod(hash22(aSeed.xy * 97.0 + floor(cycle)) * box - corner, box);
    float size = 0.03 + 0.14 * age;
    vec3 world = vec3(place.x + position.x * size, 0.03, place.y + position.z * size);
    vRing = vec3(position.xz, age);
    vec4 view = viewMatrix * vec4(world, 1.0);
    vDepth = -view.z;
    gl_Position = projectionMatrix * view;
  }
`;

const splashFragment = /* glsl */ `
  uniform vec3 uSkyHorizon;
  uniform vec2 uSplash;
  uniform float uNight;
  varying vec3 vRing;
  varying float vDepth;
  ${horizonFog}

  void main() {
    float r = length(vRing.xy);
    float ring = smoothstep(0.55, 0.8, r) * smoothstep(1.0, 0.85, r);
    float drop = smoothstep(0.35, 0.0, r) * step(vRing.z, 0.25);
    float alpha = (ring + drop * 1.6) * (1.0 - vRing.z) * uSplash.y * (1.0 - smoothstep(14.0, 24.0, vDepth));
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(uSkyHorizon * 1.5 + vec3(0.12) * (0.4 + uNight), min(alpha, 1.0));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

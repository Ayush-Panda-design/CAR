import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const FILES = { day: 'day.hdr', dusk: 'dusk.hdr', night: 'night.hdr' };
const BLOCKS = 14;
const CHANGE = 0.04; // how much the light must differ before the map is made again
const MIN_INTERVAL = 0.6; // s between two builds

const vertexShader = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uDay;
  uniform sampler2D uDusk;
  uniform sampler2D uNightSky;
  uniform vec3 uWeights;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform float uOvercast;
  varying vec3 vDirection;

  void main() {
    vec3 d = normalize(vDirection);
    vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5);
    // The photographs hold a very bright sun, which is clipped so it does not flare.
    vec3 sky = min(texture2D(uDay, uv).rgb, vec3(6.0)) * uWeights.x * 0.85
      + min(texture2D(uDusk, uv).rgb, vec3(6.0)) * uWeights.y * 1.1
      + min(texture2D(uNightSky, uv).rgb, vec3(3.0)) * uWeights.z * 0.9;
    float grey = dot(sky, vec3(0.2126, 0.7152, 0.0722));
    sky = mix(sky, uHorizon * (0.7 + 0.5 * min(grey, 1.0)), uOvercast * 0.85);
    sky = mix(uHorizon, sky, smoothstep(0.0, 0.1, d.y));
    gl_FragColor = vec4(mix(sky, uGround, smoothstep(0.0, 0.2, -d.y)), 1.0);
  }
`;

/**
 * Reflections for paint, glass and wet road: CC0 sky photographs from Poly Haven, blended by
 * the time of day, with blocks and lamps standing in for the city around.
 */
export class EnvironmentMap {
  constructor(webgl, manager) {
    this.webgl = webgl;
    this.manager = manager;
    this.generator = new THREE.PMREMGenerator(webgl);
    this.target = null;
    this.users = new Set();
    this.built = null;
    this.wait = 0;
  }

  get texture() {
    return this.target.texture;
  }

  /** Loads the photographs. The map can be used once this resolves. */
  async load(environment, overcast) {
    const loader = new HDRLoader(this.manager);
    const base = `${import.meta.env.BASE_URL}hdri/`;
    const [day, dusk, night] = await Promise.all(Object.values(FILES).map((file) => loader.loadAsync(base + file)));
    this.textures = [day, dusk, night];
    this.createScene(day, dusk, night);
    this.build(environment, overcast);
  }

  createScene(day, dusk, night) {
    this.scene = new THREE.Scene();
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uDay: { value: day }, uDusk: { value: dusk }, uNightSky: { value: night },
        uWeights: { value: new THREE.Vector3() }, uHorizon: { value: new THREE.Color() },
        uGround: { value: new THREE.Color() }, uOvercast: { value: 0 },
      },
    });
    const sphere = new THREE.SphereGeometry(20, 32, 16);
    const panel = new THREE.BoxGeometry(1, 1, 1);
    this.scene.add(new THREE.Mesh(sphere, this.material));
    this.buildingMaterial = new THREE.MeshBasicMaterial();
    this.lampMaterial = new THREE.MeshBasicMaterial();
    for (let i = 0; i < BLOCKS; i += 1) {
      const angle = (i / BLOCKS) * Math.PI * 2;
      const height = 2 + ((i * 7) % 5);
      const block = new THREE.Mesh(panel, this.buildingMaterial);
      block.scale.set(3, height, 3);
      block.position.set(Math.cos(angle) * 14, height / 2 - 0.5, Math.sin(angle) * 14);
      const lamp = new THREE.Mesh(panel, this.lampMaterial);
      lamp.scale.set(1.4, 0.25, 0.25);
      lamp.position.set(Math.cos(angle + 0.2) * 11, 1 + (i % 3), Math.sin(angle + 0.2) * 11);
      this.scene.add(block, lamp);
    }
    this.geometries = [sphere, panel];
  }

  /** Materials given here follow later rebuilds. */
  track(...materials) {
    for (const material of materials) {
      this.users.add(material);
      material.envMap = this.texture;
    }
  }

  untrack(...materials) {
    for (const material of materials) this.users.delete(material);
  }

  /** Makes the map again when the light has changed enough to show. */
  update(dt, environment, overcast) {
    this.wait -= dt;
    if (this.wait > 0) return;
    const { envWeights, horizonColor, night } = environment;
    const last = this.built;
    const change = Math.abs(envWeights.x - last.x) + Math.abs(envWeights.y - last.y) + Math.abs(envWeights.z - last.z)
      + Math.abs(horizonColor.r - last.r) + Math.abs(horizonColor.g - last.g) + Math.abs(night - last.night)
      + Math.abs(overcast - last.overcast);
    if (change > CHANGE) this.build(environment, overcast);
  }

  build(environment, overcast) {
    const { envWeights, horizonColor, floorColor, night } = environment;
    const { uniforms } = this.material;
    uniforms.uWeights.value.copy(envWeights);
    uniforms.uHorizon.value.copy(horizonColor);
    uniforms.uGround.value.copy(floorColor).multiplyScalar(0.45);
    uniforms.uOvercast.value = overcast;
    this.buildingMaterial.color.set(0x4a4f57).lerp(nightBlock, night);
    this.lampMaterial.color.set(0xffdca8).multiplyScalar(0.8 + night * 3);

    const previous = this.target;
    this.target = this.generator.fromScene(this.scene, 0.02);
    for (const material of this.users) material.envMap = this.target.texture;
    previous?.dispose();
    this.built = {
      x: envWeights.x, y: envWeights.y, z: envWeights.z, r: horizonColor.r, g: horizonColor.g, night, overcast,
    };
    this.wait = MIN_INTERVAL;
  }

  dispose() {
    this.target?.dispose();
    this.generator.dispose();
    for (const texture of this.textures ?? []) texture.dispose();
    for (const geometry of this.geometries ?? []) geometry.dispose();
    this.material?.dispose();
    this.buildingMaterial?.dispose();
    this.lampMaterial?.dispose();
  }
}

const nightBlock = new THREE.Color(0x14161c);

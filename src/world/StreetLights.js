import * as THREE from 'three';
import { BillboardBatch, createBillboardMaterial } from '../fx/Billboards.js';
import { smoothstep } from '../core/utils/math.js';
import { REFLECT_LAYER } from './WetReflections.js';

const MAX_HALOS = 96;

/**
 * Street lamps that are lit at night. Every lamp glows through its own material; only the
 * few nearest the player cast real light, from a small pool that moves with them. Halos
 * round the nearby lamps grow in fog and rain.
 */
export class StreetLights {
  /** lamps: Float32Array of x, y, z for every lamp head. */
  constructor({ scene, settings, lamps, uniforms }) {
    this.scene = scene;
    this.settings = settings;
    this.lamps = lamps;
    this.lights = [];
    this.nearest = [];
    this.distances = [];
    const noGlow = { uGlowPosition: { value: new THREE.Vector3() }, uGlowColor: { value: new THREE.Color(0, 0, 0) } };
    this.halos = new BillboardBatch(MAX_HALOS, createBillboardMaterial(uniforms, noGlow, { additive: true, pull: 0.8, fog: false }));
    this.halos.mesh.layers.enable(REFLECT_LAYER);
    scene.add(this.halos.mesh);
    this.color = new THREE.Color();
  }

  /** Changing the number of lights recompiles materials, so it only follows the preset. */
  setCount(count) {
    while (this.lights.length > count) {
      const light = this.lights.pop();
      light.removeFromParent();
      light.dispose();
    }
    while (this.lights.length < count) {
      const light = new THREE.PointLight(0xffffff, 0);
      light.layers.enable(REFLECT_LAYER);
      this.scene.add(light);
      this.lights.push(light);
    }
    this.nearest = new Array(count + 1).fill(0);
    this.distances = new Array(count + 1).fill(Infinity);
  }

  update(focus, camera, night, fog, rain) {
    const { settings, lamps } = this;
    const lit = smoothstep(0.25, 0.85, night);
    this.color.set(settings.color);

    // The nearest lamps to the player, kept sorted without making new arrays.
    const size = this.distances.length;
    this.distances.fill(Infinity);
    const reach = settings.haloRange * settings.haloRange;
    const haloAlpha = lit * (settings.haloOpacity + fog * 0.4 + rain * 0.12);
    const haloSize = settings.haloSize * (1 + fog * 2.6 + rain * 0.6);
    let halos = 0;
    for (let i = 0; i < lamps.length; i += 3) {
      const dx = lamps[i] - focus.x;
      const dz = lamps[i + 2] - focus.z;
      const squared = dx * dx + dz * dz;
      if (squared < this.distances[size - 1]) {
        let slot = size - 1;
        while (slot > 0 && this.distances[slot - 1] > squared) {
          this.distances[slot] = this.distances[slot - 1];
          this.nearest[slot] = this.nearest[slot - 1];
          slot -= 1;
        }
        this.distances[slot] = squared;
        this.nearest[slot] = i;
      }
      const cx = lamps[i] - camera.position.x;
      const cz = lamps[i + 2] - camera.position.z;
      const away = cx * cx + cz * cz;
      if (haloAlpha > 0.01 && away < reach && halos < MAX_HALOS) {
        const fade = 1 - smoothstep(reach * 0.5, reach, away);
        this.halos.write(halos, lamps[i], lamps[i + 1], lamps[i + 2], haloSize, 0, haloAlpha * fade, -100, this.color);
        halos += 1;
      }
    }
    this.halos.commit(halos);

    // A lamp fades to nothing as it drops out of the set, so the lights never jump.
    const cut = Math.sqrt(this.distances[size - 1]);
    this.lights.forEach((light, slot) => {
      const i = this.nearest[slot];
      const distance = Math.sqrt(this.distances[slot]);
      light.color.copy(this.color);
      light.distance = settings.distance;
      light.decay = settings.decay;
      light.intensity = distance === Infinity ? 0 : settings.intensity * lit * (1 - smoothstep(cut * 0.55, cut, distance));
      if (distance !== Infinity) light.position.set(lamps[i], lamps[i + 1] - 0.25, lamps[i + 2]);
    });
  }

  dispose() {
    this.setCount(0);
    this.halos.dispose();
  }
}

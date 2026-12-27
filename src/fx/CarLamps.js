import * as THREE from 'three';
import { BillboardBatch, createBillboardMaterial } from './Billboards.js';
import { REFLECT_LAYER } from '../world/WetReflections.js';

const LAMPS = [
  { key: 'head', color: new THREE.Color(1, 0.93, 0.82), front: true, size: 'head' },
  { key: 'head', color: new THREE.Color(1, 0.93, 0.82), front: true, size: 'head' },
  { key: 'tail', color: new THREE.Color(1, 0.05, 0.02), front: false, size: 'tail' },
  { key: 'tail', color: new THREE.Color(1, 0.05, 0.02), front: false, size: 'tail' },
  { key: 'left', color: new THREE.Color(1, 0.45, 0.02), front: true, size: 'indicator' },
  { key: 'right', color: new THREE.Color(1, 0.45, 0.02), front: true, size: 'indicator' },
  { key: 'left', color: new THREE.Color(1, 0.45, 0.02), front: false, size: 'indicator' },
  { key: 'right', color: new THREE.Color(1, 0.45, 0.02), front: false, size: 'indicator' },
];

/**
 * The headlight beams and the halos round the lamps. Both lights stay in the scene at all
 * times, because adding or removing one would make every material recompile.
 */
export class CarLamps {
  constructor(settings, scene, uniforms, glow) {
    this.settings = settings;
    this.cookie = createCookie();
    this.spots = [0, 1].map(() => {
      const light = new THREE.SpotLight(0xffffff, 0);
      light.map = this.cookie;
      scene.add(light, light.target);
      return light;
    });
    this.halos = new BillboardBatch(LAMPS.length, createBillboardMaterial(uniforms, glow, { additive: true, pull: 0.22 }));
    this.halos.mesh.layers.enable(REFLECT_LAYER);
    scene.add(this.halos.mesh);
    this.world = new THREE.Vector3();
    this.forward = new THREE.Vector3();
    this.toCamera = new THREE.Vector3();
  }

  /** anchors: lamp positions in the body's own coordinates. state: from CarLights. */
  update(model, anchors, state, camera) {
    const { headlights, glows } = this.settings;
    const { body } = model;
    this.forward.set(0, 0, -1).transformDirection(body.matrixWorld);
    const share = headlights.dayShare + (1 - headlights.dayShare) * state.night;

    this.spots.forEach((light, i) => {
      light.color.set(headlights.color);
      light.intensity = state.head ? headlights.intensity * share : 0;
      light.distance = headlights.distance;
      light.decay = headlights.decay;
      light.angle = (headlights.angle * Math.PI) / 180;
      light.penumbra = headlights.penumbra;
      light.position.copy(anchors.head[i]).applyMatrix4(body.matrixWorld).addScaledVector(this.forward, 0.12);
      light.target.position.copy(light.position).addScaledVector(this.forward, 10);
      light.target.position.y -= headlights.dip;
      light.target.updateMatrixWorld();
    });

    const glowShare = glows.dayShare + (1 - glows.dayShare) * state.night;
    let used = 0;
    for (let i = 0; i < LAMPS.length; i += 1) {
      const lamp = LAMPS[i];
      let strength = 0;
      let size = glows[lamp.size];
      let anchor;
      if (lamp.key === 'head') {
        strength = state.head ? 0.9 : 0;
        anchor = anchors.head[i % 2];
      } else if (lamp.key === 'tail') {
        strength = state.braking ? 1 : state.head ? 0.4 : 0;
        if (state.braking) size = glows.brake;
        anchor = anchors.tail[i % 2];
      } else {
        strength = state[lamp.key] ? 1 : 0;
        const end = lamp.front ? anchors.frontIndicators : anchors.rearIndicators;
        anchor = end[lamp.key === 'left' ? 0 : 1];
      }
      if (strength === 0) continue;

      this.world.copy(anchor).applyMatrix4(body.matrixWorld);
      // A lamp glows only towards the side it faces.
      this.toCamera.subVectors(camera.position, this.world).normalize();
      const facing = THREE.MathUtils.clamp(this.toCamera.dot(this.forward) * (lamp.front ? 2.5 : -2.5), 0, 1);
      if (facing === 0) continue;
      this.halos.write(used, this.world.x, this.world.y, this.world.z, size, 0, strength * facing * glowShare, -100, lamp.color);
      used += 1;
    }
    this.halos.commit(used);
  }

  dispose() {
    for (const light of this.spots) {
      light.removeFromParent();
      light.target.removeFromParent();
      light.dispose();
    }
    this.cookie.dispose();
    this.halos.dispose();
  }
}

/** The shape of a beam: a wide bright band, soft at the edges and dim above the horizon. */
function createCookie() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  context.fillStyle = '#000';
  context.fillRect(0, 0, size, size);
  const spot = (x, y, radiusX, radiusY, strength) => {
    context.save();
    context.translate(x, y);
    context.scale(radiusX, radiusY);
    const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, `rgba(255,255,255,${strength})`);
    gradient.addColorStop(0.55, `rgba(255,255,255,${strength * 0.55})`);
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(-1, -1, 2, 2);
    context.restore();
  };
  spot(size / 2, size * 0.62, size * 0.5, size * 0.34, 0.7);
  spot(size / 2, size * 0.54, size * 0.26, size * 0.14, 0.8);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

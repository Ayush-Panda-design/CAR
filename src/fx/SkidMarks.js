import * as THREE from 'three';
import { horizonFog } from '../world/materials.js';

const RESTART_DISTANCE = 3; // m, a longer jump starts a new mark

/**
 * Tyre marks on the road: short quads in one mesh. The oldest are overwritten when the
 * buffer is full, and every mark fades with age.
 */
export class SkidMarks {
  constructor(settings, uniforms) {
    this.settings = settings;
    this.uniforms = uniforms;
    const { capacity } = settings;
    this.next = 0;
    this.firstNew = 0;
    this.added = 0;
    this.trails = Array.from({ length: 4 }, () => ({ active: false, point: new THREE.Vector3(), left: new THREE.Vector3(), right: new THREE.Vector3(), alpha: 0 }));

    const geometry = new THREE.BufferGeometry();
    this.position = new THREE.BufferAttribute(new Float32Array(capacity * 12), 3);
    // birth time, strength, side (-1 or 1)
    this.data = new THREE.BufferAttribute(new Float32Array(capacity * 12), 3);
    for (let i = 0; i < capacity * 4; i += 1) this.data.setXYZ(i, -1e6, 0, 0);
    const indices = new Uint32Array(capacity * 6);
    for (let i = 0; i < capacity; i += 1) indices.set([0, 1, 3, 0, 3, 2].map((corner) => i * 4 + corner), i * 6);
    this.position.setUsage(THREE.DynamicDrawUsage);
    this.data.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('aData', this.data);
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    // Two ranges, because the ring can wrap round within one frame.
    this.uploadRanges = [this.position, this.data].map((attribute) => ({
      attribute, first: { start: 0, count: 0 }, second: { start: 0, count: 0 },
    }));

    const material = new THREE.ShaderMaterial({
      name: 'skidMarks',
      uniforms: {
        uTime: uniforms.uTime, uNoise: uniforms.uNoise, uSkyHorizon: uniforms.uSkyHorizon,
        uFogNear: uniforms.uFogNear, uFogFar: uniforms.uFogFar, uFogDensity: uniforms.uFogDensity,
        uLife: { value: settings.life }, uOpacity: { value: settings.opacity },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aData;
        uniform float uTime;
        uniform float uLife;
        varying vec3 vData;
        varying vec3 vWorld;
        varying float vDepth;
        void main() {
          float age = clamp((uTime - aData.x) / uLife, 0.0, 1.0);
          vData = vec3((1.0 - smoothstep(0.55, 1.0, age)) * aData.y, aData.z, 0.0);
          vWorld = position;
          vec4 view = viewMatrix * vec4(position, 1.0);
          vDepth = -view.z;
          gl_Position = projectionMatrix * view;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uNoise;
        uniform vec3 uSkyHorizon;
        uniform float uFogNear;
        uniform float uFogFar;
        uniform float uOpacity;
        varying vec3 vData;
        varying vec3 vWorld;
        varying float vDepth;
        ${horizonFog}
        void main() {
          float grain = texture2D(uNoise, vWorld.xz * 1.7).b;
          float edge = smoothstep(1.0, 0.55, abs(vData.y));
          float alpha = vData.x * edge * (0.55 + 0.75 * grain) * uOpacity;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(0.006, 0.006, 0.007, min(alpha, 1.0));
          #include <colorspace_fragment>
          gl_FragColor.rgb = applyHorizonFog(gl_FragColor.rgb, uSkyHorizon, fogAmount(vDepth, uFogNear, uFogFar));
        }
      `,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -12,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'SkidMarks';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  /** Ends the mark of one wheel. */
  lift(wheel) {
    this.trails[wheel].active = false;
  }

  /** Extends the mark of one wheel to a contact point. strength runs from 0 to 1. */
  mark(wheel, point, width, strength) {
    const trail = this.trails[wheel];
    const dx = point.x - trail.point.x;
    const dz = point.z - trail.point.z;
    const distance = Math.hypot(dx, dz);
    if (!trail.active || distance > RESTART_DISTANCE) {
      trail.active = true;
      trail.point.copy(point);
      trail.alpha = 0; // the mark starts faintly
      trail.left.set(Infinity, 0, 0);
      return;
    }
    if (distance < this.settings.segmentLength) return;

    const half = width / 2;
    const sideX = (-dz / distance) * half;
    const sideZ = (dx / distance) * half;
    const y = point.y + 0.018;
    if (!Number.isFinite(trail.left.x)) {
      trail.left.set(trail.point.x - sideX, trail.point.y + 0.018, trail.point.z - sideZ);
      trail.right.set(trail.point.x + sideX, trail.point.y + 0.018, trail.point.z + sideZ);
    }

    const i = this.next * 4;
    const time = this.uniforms.uTime.value;
    this.position.setXYZ(i, trail.left.x, trail.left.y, trail.left.z);
    this.position.setXYZ(i + 1, trail.right.x, trail.right.y, trail.right.z);
    trail.left.set(point.x - sideX, y, point.z - sideZ);
    trail.right.set(point.x + sideX, y, point.z + sideZ);
    this.position.setXYZ(i + 2, trail.left.x, y, trail.left.z);
    this.position.setXYZ(i + 3, trail.right.x, y, trail.right.z);
    this.data.setXYZ(i, time, trail.alpha, -1);
    this.data.setXYZ(i + 1, time, trail.alpha, 1);
    this.data.setXYZ(i + 2, time, strength, -1);
    this.data.setXYZ(i + 3, time, strength, 1);

    trail.alpha = strength;
    trail.point.copy(point);
    if (this.added === 0) this.firstNew = this.next;
    this.added += 1;
    this.next = (this.next + 1) % this.settings.capacity;
  }

  /** Sends this frame's new segments to the graphics card. */
  commit() {
    if (this.added === 0) return;
    const { capacity } = this.settings;
    const head = Math.min(this.added, capacity - this.firstNew);
    for (const { attribute, first, second } of this.uploadRanges) {
      attribute.updateRanges.length = 0;
      first.start = this.firstNew * 12;
      first.count = head * 12;
      attribute.updateRanges.push(first);
      if (this.added > head) {
        second.start = 0;
        second.count = (this.added - head) * 12;
        attribute.updateRanges.push(second);
      }
      attribute.needsUpdate = true;
    }
    this.added = 0;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

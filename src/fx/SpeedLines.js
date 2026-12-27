import * as THREE from 'three';
import { damp } from '../core/utils/math.js';

/** Streaks rushing out from the middle of the screen while boosting. One full screen quad. */
export class SpeedLines {
  constructor(settings, uniforms) {
    this.settings = settings;
    this.amount = 0;
    const material = new THREE.ShaderMaterial({
      name: 'speedLines',
      uniforms: { uTime: uniforms.uTime, uAmount: { value: 0 } },
      vertexShader: 'varying vec2 vPoint; void main() { vPoint = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uAmount;
        varying vec2 vPoint;
        float hash(float n) { return fract(sin(n * 91.7) * 43758.5453); }
        void main() {
          float radius = length(vPoint);
          float turn = atan(vPoint.y, vPoint.x) / 6.28318 + 0.5;
          float cell = floor(turn * 160.0);
          float thin = 1.0 - abs(fract(turn * 160.0) - 0.5) * 2.0;
          float travel = fract(radius * 0.55 - uTime * (1.6 + hash(cell)) + hash(cell + 7.0));
          float streak = step(0.72, hash(cell + 3.0)) * smoothstep(0.0, 0.25, travel) * smoothstep(0.75, 0.3, travel);
          float alpha = uAmount * streak * thin * smoothstep(0.45, 1.25, radius);
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(0.85, 0.92, 1.0, alpha);
        }
      `,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 100;
    this.mesh.visible = false;
  }

  update(dt, boosting, speed) {
    const { strength, minSpeed } = this.settings;
    const wanted = boosting && speed > minSpeed ? Math.min(1, (speed - minSpeed) / minSpeed + 0.35) : 0;
    this.amount = damp(this.amount, wanted, 6, dt);
    this.mesh.material.uniforms.uAmount.value = this.amount * strength;
    this.mesh.visible = this.amount > 0.01;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

import * as THREE from 'three';
import { clamp, damp } from './utils/math.js';

/**
 * Temporary flying camera for inspecting the city. Drag to look, use the driving keys to
 * move, E and Q to rise and sink, and the mouse wheel to change speed.
 */
export class FreeCamera {
  constructor(settings, camera, element) {
    this.settings = settings;
    this.camera = camera;
    this.element = element;
    this.enabled = false;
    this.speed = settings.speed;
    this.yaw = 0;
    this.pitch = 0;
    this.velocity = new THREE.Vector3();
    this.wanted = new THREE.Vector3();
    this.dragPointer = null;

    this.onPointerDown = this.onPointerDown.bind(this);
    this.onPointerMove = this.onPointerMove.bind(this);
    this.onPointerUp = this.onPointerUp.bind(this);
    this.onWheel = this.onWheel.bind(this);
    element.addEventListener('pointerdown', this.onPointerDown);
    element.addEventListener('pointermove', this.onPointerMove);
    element.addEventListener('pointerup', this.onPointerUp);
    element.addEventListener('pointercancel', this.onPointerUp);
    element.addEventListener('wheel', this.onWheel, { passive: true });
  }

  toggle() {
    this.enabled = !this.enabled;
    this.dragPointer = null;
    if (!this.enabled) return;
    // Continue from wherever the chase camera was.
    const euler = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.yaw = euler.y;
    this.pitch = euler.x;
    this.velocity.set(0, 0, 0);
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();
  }

  update(dt, input) {
    const { boostMultiplier, acceleration, minHeight } = this.settings;
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    this.wanted.set(input.steer, 0, input.brake - input.throttle);
    if (this.wanted.lengthSq() > 1) this.wanted.normalize();
    this.wanted.applyQuaternion(this.camera.quaternion);
    this.wanted.y += Number(input.isDown('freeCameraUp')) - Number(input.isDown('freeCameraDown'));
    this.wanted.multiplyScalar(this.speed * (input.isDown('freeCameraFast') ? boostMultiplier : 1));

    for (const axis of ['x', 'y', 'z']) {
      this.velocity[axis] = damp(this.velocity[axis], this.wanted[axis], acceleration, dt);
    }
    this.camera.position.addScaledVector(this.velocity, dt);
    this.camera.position.y = Math.max(this.camera.position.y, minHeight);
  }

  onPointerDown(event) {
    if (!this.enabled) return;
    this.dragPointer = event.pointerId;
    this.element.setPointerCapture(event.pointerId);
  }

  onPointerMove(event) {
    if (event.pointerId !== this.dragPointer) return;
    const { lookSpeed, maxPitch } = this.settings;
    this.yaw -= event.movementX * lookSpeed;
    this.pitch = clamp(this.pitch - event.movementY * lookSpeed, -maxPitch, maxPitch);
  }

  onPointerUp(event) {
    if (event.pointerId === this.dragPointer) this.dragPointer = null;
  }

  onWheel(event) {
    if (!this.enabled) return;
    const { wheelFactor, speedLimits } = this.settings;
    const factor = event.deltaY < 0 ? wheelFactor : 1 / wheelFactor;
    this.speed = clamp(this.speed * factor, speedLimits[0], speedLimits[1]);
  }

  dispose() {
    this.element.removeEventListener('pointerdown', this.onPointerDown);
    this.element.removeEventListener('pointermove', this.onPointerMove);
    this.element.removeEventListener('pointerup', this.onPointerUp);
    this.element.removeEventListener('pointercancel', this.onPointerUp);
    this.element.removeEventListener('wheel', this.onWheel);
  }
}

import * as THREE from 'three';

const FLASH_TIME = 0.11;

/** Exhaust puffs, and the flash of a backfire when the gearbox shifts at high revs. */
export class ExhaustEffects {
  constructor(settings, pool, flashes) {
    this.settings = settings;
    this.pool = pool;
    this.flashes = flashes; // BillboardBatch with room for two
    this.puffSpec = {
      life: 0.8, size: 0.12, endSize: 0.75, opacity: 0.16,
      color: new THREE.Color(0.5, 0.5, 0.52), drag: 2.2, gravity: -0.25, windShare: 1, streak: 0,
    };
    this.flashColor = new THREE.Color(1, 0.5, 0.12);
    this.coreColor = new THREE.Color(1, 0.85, 0.55);
    this.outlet = new THREE.Vector3();
    this.back = new THREE.Vector3();
    this.gear = 1;
    this.rpm = 0;
    this.debt = 0;
    this.flash = 0;
  }

  /** outlets: exhaust pipe ends in the body's own coordinates. */
  update(dt, car, outlets) {
    const { exhaust, backfire } = this.settings;
    const { drivetrain, body, speed, throttle } = car.physics;
    const { matrixWorld } = car.model.body;
    this.back.set(0, 0, 1).transformDirection(matrixWorld);
    const ground = car.view.position.y;

    const shifted = drivetrain.gear !== this.gear && drivetrain.gear > 0 && this.gear > 0;
    if (shifted && this.rpm > car.data.engine.redlineRpm * backfire.rpmShare) this.flash = FLASH_TIME;
    this.gear = drivetrain.gear;
    this.rpm = drivetrain.rpm;

    this.puffSpec.opacity = exhaust.opacity;
    if (Math.abs(speed) < exhaust.maxSpeed) this.debt += exhaust.rate * (0.35 + throttle) * dt;
    else this.debt = 0;
    const puff = this.debt >= 1;
    if (puff) this.debt %= 1;

    this.flash = Math.max(0, this.flash - dt);
    const strength = this.flash / FLASH_TIME;
    let used = 0;
    for (let i = 0; i < outlets.length; i += 1) {
      this.outlet.copy(outlets[i]).applyMatrix4(matrixWorld).addScaledVector(this.back, 0.1);
      const { x, y, z } = this.outlet;
      if (puff) {
        const push = 0.8 + throttle * 1.6;
        this.pool.emit(
          this.puffSpec, x, y, z,
          body.velocity.x * 0.5 + this.back.x * push, 0.15, body.velocity.z * 0.5 + this.back.z * push,
          ground,
        );
      }
      if (strength > 0) {
        const flicker = 0.7 + Math.random() * 0.6;
        this.flashes.write(used, x + this.back.x * 0.12, y, z + this.back.z * 0.12, 0.75 * flicker, 0, strength, -100, this.flashColor);
        this.flashes.write(used + 1, x, y, z, 0.3 * flicker, 0, strength, -100, this.coreColor);
        used += 2;
      }
    }
    this.flashes.commit(used);
  }
}

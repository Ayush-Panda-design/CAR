import * as THREE from 'three';

/** Skid marks and smoke from tyres that slip, taken from the physics tyre state. */
export class TireEffects {
  constructor(smoke, skid, marks, pool) {
    this.smoke = smoke;
    this.skid = skid; // settings
    this.marks = marks; // SkidMarks
    this.pool = pool;
    this.debt = [0, 0, 0, 0];
    this.point = new THREE.Vector3();
    this.sprayDebt = [0, 0, 0, 0];
    this.spray = {
      life: 0.6, size: 0.2, endSize: 1.5, opacity: 0.16,
      color: new THREE.Color(0.8, 0.84, 0.9), drag: 2.4, gravity: 2.5, windShare: 0.5, streak: 0,
    };
    this.spec = {
      life: 1, size: 1, endSize: 1, opacity: 1,
      color: new THREE.Color(0.85, 0.85, 0.87), drag: 1.7, gravity: -0.35, windShare: 1, streak: 0,
    };
  }

  /** wetness: how wet the road is, from 0 to 1. */
  update(dt, car, wetness) {
    const { smoke, skid, spec } = this;
    spec.life = smoke.life;
    spec.size = smoke.size;
    spec.endSize = smoke.endSize;
    // Water keeps the rubber cool: little smoke, faint marks and a spray instead.
    spec.opacity = smoke.opacity * (1 - 0.6 * wetness);
    const { physics, data } = car;
    const { vehicle, body } = physics;
    for (let i = 0; i < 4; i += 1) {
      const tire = vehicle.tires[i];
      const contact = vehicle.wheelInfos[i].raycastResult;
      if (!contact.body || tire.load <= 0) {
        this.marks.lift(i);
        continue;
      }
      this.point.copy(contact.hitPointWorld);
      if (i >= 2) this.splashUp(dt, i, body.velocity, Math.abs(physics.speed), wetness);

      const sliding = tire.slip > skid.minSlip ? tire.slideSpeed - skid.minSlideSpeed : 0;
      if (sliding > 0) this.marks.mark(i, this.point, data.dimensions.wheelWidth, Math.min(1, 0.3 + sliding * 0.14) * (1 - 0.7 * wetness));
      else this.marks.lift(i);

      const excess = tire.slip > smoke.minSlip ? tire.slideSpeed - smoke.minSlideSpeed : 0;
      if (excess <= 0) {
        this.debt[i] = 0;
        continue;
      }
      this.debt[i] += Math.min(smoke.maxRate, excess * smoke.rate) * dt;
      while (this.debt[i] >= 1) {
        this.debt[i] -= 1;
        // Spread along the distance covered since the last frame.
        const back = Math.random() * dt;
        this.pool.emit(
          spec,
          this.point.x - body.velocity.x * back + (Math.random() - 0.5) * 0.35,
          this.point.y + 0.2,
          this.point.z - body.velocity.z * back + (Math.random() - 0.5) * 0.35,
          body.velocity.x * 0.22 + (Math.random() - 0.5) * 1.8,
          0.3 + Math.random() * 0.9,
          body.velocity.z * 0.22 + (Math.random() - 0.5) * 1.8,
          this.point.y,
          Math.min(1, 0.45 + excess * 0.12),
        );
      }
    }
    this.marks.commit();
  }

  /** Water thrown up behind a rear wheel. */
  splashUp(dt, i, velocity, speed, wetness) {
    if (wetness < 0.35 || speed < 7) return;
    this.sprayDebt[i] += Math.min(22, (speed - 7) * 1.4) * wetness * dt;
    while (this.sprayDebt[i] >= 1) {
      this.sprayDebt[i] -= 1;
      const back = Math.random() * dt;
      this.pool.emit(
        this.spray,
        this.point.x - velocity.x * back, this.point.y + 0.18, this.point.z - velocity.z * back,
        velocity.x * 0.45 + (Math.random() - 0.5) * 1.4,
        0.8 + Math.random() * 1.4,
        velocity.z * 0.45 + (Math.random() - 0.5) * 1.4,
        this.point.y,
        Math.min(1, speed / 22),
      );
    }
  }
}

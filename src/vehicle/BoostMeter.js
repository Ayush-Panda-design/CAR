import { clamp } from '../core/utils/math.js';

/** Charge for the boost: drains while used and refills after a short wait. */
export class BoostMeter {
  constructor(settings) {
    this.settings = settings;
    this.reset();
  }

  reset() {
    this.charge = 1; // 0 to 1
    this.active = false;
    this.timeSinceUse = 0;
  }

  /** Returns true while boosting. */
  update(dt, wanted) {
    const { drainTime, rechargeTime, rechargeDelay, minimumToStart } = this.settings;
    this.active = wanted && this.charge > (this.active ? 0 : minimumToStart);
    if (this.active) {
      this.timeSinceUse = 0;
      this.charge = clamp(this.charge - dt / drainTime, 0, 1);
    } else {
      this.timeSinceUse += dt;
      if (this.timeSinceUse >= rechargeDelay) this.charge = clamp(this.charge + dt / rechargeTime, 0, 1);
    }
    return this.active;
  }
}

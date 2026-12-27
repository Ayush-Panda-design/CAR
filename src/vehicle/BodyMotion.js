import { clamp } from '../core/utils/math.js';

const DEGREES = Math.PI / 180;
const GRAVITY = 9.82;
const STEP = 1 / 120;

/**
 * Extra lean and dive of the car's body, on top of what the physics does. It only moves the
 * painted body, never the wheels or the collision shape.
 */
export class BodyMotion {
  constructor(settings) {
    this.settings = settings;
    this.roll = { value: 0, velocity: 0 };
    this.pitch = { value: 0, velocity: 0 };
  }

  reset() {
    this.roll.value = 0;
    this.roll.velocity = 0;
    this.pitch.value = 0;
    this.pitch.velocity = 0;
  }

  /**
   * Turns the group. acceleration: m/s^2 forwards. lateral: m/s^2 to the right.
   * softness is above 1 for softly sprung cars.
   */
  update(dt, group, acceleration, lateral, softness) {
    const { rollPerG, pitchPerG, maxAngle, pivotHeight } = this.settings;
    const limit = maxAngle * DEGREES;
    const scale = (DEGREES * softness) / GRAVITY;
    // Cornering throws the body outwards; braking dips the nose and power lifts it.
    this.follow(this.roll, clamp(lateral * rollPerG * scale, -limit, limit), dt);
    this.follow(this.pitch, clamp(acceleration * pitchPerG * scale, -limit, limit), dt);
    group.position.y = pivotHeight;
    group.rotation.set(this.pitch.value, 0, this.roll.value);
  }

  follow(state, target, dt) {
    const { stiffness, damping } = this.settings;
    const drag = 2 * damping * Math.sqrt(stiffness);
    for (let left = dt; left > 0; left -= STEP) {
      const step = Math.min(left, STEP);
      state.velocity += (stiffness * (target - state.value) - drag * state.velocity) * step;
      state.value += state.velocity * step;
    }
  }
}

import { clamp, damp, lerp } from '../core/utils/math.js';

const RPM_PER_RADIAN = 60 / (Math.PI * 2);
const LIMITER_FADE = 180; // rpm over which the limiter cuts the engine
const RPM_RESPONSE = 14; // 1/s, engine speed smoothing

/** Engine, clutch and automatic gearbox. Gear -1 is reverse and 1 to 6 are forward. */
export class Drivetrain {
  constructor(car) {
    this.car = car;
    this.reset();
  }

  reset() {
    this.gear = 1;
    this.rpm = this.car.engine.idleRpm;
    this.shiftTimer = 0;
    this.timeSinceShift = 1;
    this.drive = 0;
  }

  get isShifting() {
    return this.shiftTimer > 0;
  }

  ratioOf(gear) {
    const { ratios, reverseRatio, finalDrive } = this.car.gearbox;
    return (gear < 0 ? -reverseRatio : ratios[gear - 1]) * finalDrive;
  }

  /** Engine speed that matches a wheel speed (rad/s) in a gear. */
  rpmAt(wheelSpeed, gear = this.gear) {
    return wheelSpeed * this.ratioOf(gear) * RPM_PER_RADIAN;
  }

  torqueAt(rpm) {
    const { torqueCurve, peakTorque } = this.car.engine;
    let last = torqueCurve[0];
    for (const point of torqueCurve) {
      if (rpm <= point[0]) {
        const span = point[0] - last[0];
        return peakTorque * (span > 0 ? lerp(last[1], point[1], (rpm - last[0]) / span) : point[1]);
      }
      last = point;
    }
    return peakTorque * last[1];
  }

  engage(gear) {
    if (gear === this.gear) return;
    this.gear = gear;
    this.shiftTimer = this.car.gearbox.shiftTime;
    this.timeSinceShift = 0;
  }

  /**
   * Returns the torque for all driven wheels together, in Nm. Negative values push backwards.
   *
   * roadSpeed: wheel speed (rad/s) that matches the car's speed, used to choose gears
   * wheelSpeed: actual speed of the driven wheels, which is higher when they spin
   * holdGear: keeps the current gear, for example during a drift
   */
  update(dt, { throttle, roadSpeed, wheelSpeed, torqueMultiplier, holdGear }) {
    const { engine, gearbox } = this.car;
    this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    this.timeSinceShift += dt;
    this.chooseGear(throttle, roadSpeed, holdGear);

    const drivenRpm = this.rpmAt(wheelSpeed);
    // Pulling away, the clutch slips so the engine can stay in its useful range.
    const clutchRpm = Math.abs(this.gear) === 1 ? lerp(engine.idleRpm, engine.launchRpm, throttle) : engine.idleRpm;
    const engineRpm = Math.max(drivenRpm, clutchRpm);
    this.rpm = damp(this.rpm, Math.min(engineRpm, engine.redlineRpm + LIMITER_FADE), RPM_RESPONSE, dt);

    const ratio = this.ratioOf(this.gear) * gearbox.efficiency;
    if (this.isShifting) {
      this.drive = 0;
      return 0;
    }
    const limiter = clamp((engine.redlineRpm + LIMITER_FADE - drivenRpm) / LIMITER_FADE, 0, 1);
    const push = this.torqueAt(engineRpm) * throttle * torqueMultiplier * limiter;
    const drag = engine.braking * (1 - throttle) * clamp(drivenRpm / engine.redlineRpm, -1, 1);
    this.drive = push - drag;
    return this.drive * ratio;
  }

  chooseGear(throttle, roadSpeed, holdGear) {
    const { ratios, minShiftInterval, upshiftRpm, upshiftRpmLight, downshiftRpm, kickdownRpm } = this.car.gearbox;
    if (this.gear < 0 || this.isShifting || this.timeSinceShift < minShiftInterval) return;

    const rpm = this.rpmAt(roadSpeed);
    if (!holdGear && this.gear < ratios.length && rpm > lerp(upshiftRpmLight, upshiftRpm, throttle)) {
      this.engage(this.gear + 1);
      return;
    }
    if (this.gear > 1 && rpm < lerp(downshiftRpm, kickdownRpm, throttle)
      && this.rpmAt(roadSpeed, this.gear - 1) < lerp(upshiftRpmLight, upshiftRpm, throttle)) {
      this.engage(this.gear - 1);
    }
  }

  /** Strongest push the engine can give at a road speed (m/s), in newtons. */
  maxForceAt(speed) {
    const { engine, gearbox, dimensions } = this.car;
    let best = 0;
    for (let gear = 1; gear <= gearbox.ratios.length; gear += 1) {
      const rpm = this.rpmAt(speed / dimensions.wheelRadius, gear);
      if (rpm > engine.redlineRpm) continue;
      const force = (this.torqueAt(rpm) * this.ratioOf(gear) * gearbox.efficiency) / dimensions.wheelRadius;
      best = Math.max(best, force);
    }
    return best;
  }
}

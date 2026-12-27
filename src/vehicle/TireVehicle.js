import * as CANNON from 'cannon-es';
import { clamp, lerp } from '../core/utils/math.js';

const SOLVER_STEPS = 22; // halvings when solving for the wheel speed
const STOP_SHARE = 0.9; // most of a tire's slip that one step may cancel, below 1 for stability

/**
 * cannon-es RaycastVehicle with its friction replaced by a slip-based tire model.
 *
 * The original clips the sideways force at a limit, so a car either sticks or lets go. Here
 * grip rises with slip, peaks, and falls off gradually. Each wheel also has its own speed,
 * so wheel spin and locked wheels use up side grip the way they do on a real car.
 *
 * Forward is -Z, right is +X, and positive steering turns left.
 */
export class TireVehicle extends CANNON.RaycastVehicle {
  constructor({ chassisBody, tires, antiRoll }) {
    super({ chassisBody, indexRightAxis: 0, indexUpAxis: 1, indexForwardAxis: 2 });
    this.tireSettings = tires;
    this.antiRollSettings = antiRoll;
    this.leanAssist = true;
    this.tires = [];

    this.up = new CANNON.Vec3();
    this.right = new CANNON.Vec3();
    this.forward = new CANNON.Vec3();
    this.velocity = new CANNON.Vec3();
    this.arm = new CANNON.Vec3();
    this.impulse = new CANNON.Vec3();
  }

  addTire(wheelOptions) {
    this.addWheel({
      ...wheelOptions,
      directionLocal: new CANNON.Vec3(0, -1, 0),
      axleLocal: new CANNON.Vec3(1, 0, 0),
    });
    this.tires.push(createTire());
  }

  resetTires() {
    for (const tire of this.tires) Object.assign(tire, createTire(), { inertia: tire.inertia, grip: tire.grip, slideGrip: tire.slideGrip });
  }

  /** Called by RaycastVehicle once the suspension forces have been applied. */
  updateFriction(dt) {
    this.chassisBody.vectorToWorldFrame(CANNON.Vec3.UNIT_Y, this.up);
    this.numWheelsOnGround = 0;
    this.wheelInfos.forEach((wheel, i) => {
      if (wheel.raycastResult.body) {
        this.numWheelsOnGround += 1;
        this.updateContact(wheel, this.tires[i], dt);
      } else {
        updateAirborne(wheel, this.tires[i], dt);
      }
      // cannon keeps its own wheel angle, which ignores spin and lock.
      this.tires[i].angle += this.tires[i].speed * dt;
      wheel.sliding = this.tires[i].slip > 1;
    });
    // Applied only now, so every wheel was solved from the same state. Otherwise the car pulls
    // towards the side that was solved first.
    this.wheelInfos.forEach((wheel, i) => {
      if (wheel.raycastResult.body) this.applyTireForces(wheel, this.tires[i], dt);
    });
  }

  updateContact(wheel, tire, dt) {
    const { chassisBody, right, forward, velocity } = this;
    const normal = wheel.raycastResult.hitNormalWorld;
    const point = wheel.raycastResult.hitPointWorld;

    // Axes of the contact patch, along the ground.
    right.set(Math.cos(wheel.steering), 0, -Math.sin(wheel.steering));
    chassisBody.vectorToWorldFrame(right, right);
    right.addScaledVector(-right.dot(normal), normal, right);
    right.normalize();
    normal.cross(right, forward);

    chassisBody.getVelocityAtWorldPoint(point, velocity);
    const along = velocity.dot(forward);
    const across = velocity.dot(right);

    tire.load = Math.min(wheel.suspensionForce, wheel.maxSuspensionForce);
    this.solve(tire, wheel.radius, along, across, dt);
    tire.forward.copy(forward);
    tire.right.copy(right);
  }

  applyTireForces(wheel, tire, dt) {
    const point = wheel.raycastResult.hitPointWorld;
    this.pushAt(point, tire.forward, tire.forwardForce * dt, this.antiRollSettings.pitchInfluence);
    this.pushAt(point, tire.right, tire.sideForce * dt, this.antiRollSettings.rollInfluence);
  }

  /** Finds the wheel speed at the end of the step, then the forces that go with it. */
  solve(tire, radius, along, across, dt) {
    const { peakSlipAngle, peakSlipRatio, slideOnset, minSlipSpeed, rollingResistance } = this.tireSettings;
    const slipScale = 1 / Math.max(Math.abs(along), minSlipSpeed);
    const sideSlip = (-across * slipScale) / Math.tan((peakSlipAngle * Math.PI) / 180);
    const maxForce = tire.grip * tire.load;
    const massPerWheel = this.chassisBody.mass / this.tires.length;

    const evaluate = (speed) => {
      const slipSpeed = speed * radius - along;
      const forwardSlip = (slipSpeed * slipScale) / peakSlipRatio;
      const slip = Math.hypot(forwardSlip, sideSlip);
      const force = maxForce * gripCurve(slip, slideOnset, tire.slideGrip);
      const share = slip > 1e-6 ? force / slip : 0;
      const forwardLimit = (STOP_SHARE * massPerWheel * Math.abs(slipSpeed)) / dt;
      const sideLimit = (STOP_SHARE * massPerWheel * Math.abs(across)) / dt;
      tire.slip = slip;
      tire.forwardForce = clamp(share * forwardSlip, -forwardLimit, forwardLimit);
      tire.sideForce = clamp(share * sideSlip * tire.sideGrip, -sideLimit, sideLimit);
    };

    // Force left for driving or braking after cornering has taken its share.
    const cornering = gripCurve(Math.abs(sideSlip), slideOnset, 1);
    const available = maxForce * radius * Math.max(0.3, Math.sqrt(1 - cornering * cornering));
    const drive = clamp(tire.driveTorque, -available * tire.driveLimit, available * tire.driveLimit);
    const rolling = rollingResistance * tire.load * radius;
    const brake = Math.min(tire.brakeTorque, available * tire.brakeLimit) + tire.handbrakeTorque + rolling;

    // The tire force pulls the wheel towards rolling speed far faster than one step, so the
    // new speed is solved for directly. The imbalance only grows with speed: bisection works.
    const gain = dt / tire.inertia;
    const reach = (Math.abs(drive) + brake + maxForce * radius) * gain + 1;
    let low = Math.min(tire.speed, along / radius) - reach;
    let high = Math.max(tire.speed, along / radius) + reach;
    for (let i = 0; i < SOLVER_STEPS; i += 1) {
      const speed = (low + high) / 2;
      evaluate(speed);
      const imbalance = speed - tire.speed - gain * (drive - Math.sign(speed) * brake - tire.forwardForce * radius);
      if (imbalance > 0) high = speed;
      else low = speed;
    }
    const solved = (low + high) / 2;
    tire.speed = Math.abs(solved) < 1e-3 ? 0 : solved;
    evaluate(tire.speed);
    tire.slideSpeed = Math.hypot(tire.speed * radius - along, across);
  }

  /** Impulse at a contact point. Influence below 1 raises the point, so the body tips less. */
  pushAt(point, direction, amount, influence) {
    const { chassisBody, arm, impulse, up } = this;
    point.vsub(chassisBody.position, arm);
    const lift = this.leanAssist ? arm.dot(up) * (influence - 1) : 0;
    arm.addScaledVector(lift, up, arm);
    direction.scale(amount, impulse);
    chassisBody.applyImpulse(impulse, arm);
  }
}

function createTire() {
  return {
    // Set by the car before each step.
    driveTorque: 0,
    brakeTorque: 0,
    handbrakeTorque: 0,
    driveLimit: Infinity, // traction control, as a share of the available grip
    brakeLimit: Infinity, // anti-lock brakes, as a share of the available grip
    sideGrip: 1,
    grip: 1,
    slideGrip: 0.85,
    inertia: 1,
    // Results.
    speed: 0, // rad/s, positive rolls forwards
    angle: 0, // rad turned, for drawing the wheel
    load: 0, // N
    forwardForce: 0,
    sideForce: 0,
    slip: 0, // 1 is the grip peak, higher slides
    slideSpeed: 0, // m/s between rubber and road
    forward: new CANNON.Vec3(), // axes of the contact patch
    right: new CANNON.Vec3(),
  };
}

function updateAirborne(wheel, tire, dt) {
  const brake = tire.brakeTorque + tire.handbrakeTorque;
  let speed = tire.speed + (tire.driveTorque * dt) / tire.inertia;
  speed = Math.sign(speed) * Math.max(0, Math.abs(speed) - (brake * dt) / tire.inertia);
  Object.assign(tire, { speed, load: 0, forwardForce: 0, sideForce: 0, slip: 0, slideSpeed: 0 });
}

/** Share of peak grip: rises to 1 at a slip of 1, then eases down to slideGrip. */
export function gripCurve(slip, slideOnset, slideGrip) {
  if (slip <= 1) return slip * (2 - slip);
  const t = clamp((slip - 1) / (slideOnset - 1), 0, 1);
  return lerp(1, slideGrip, t * t * (3 - 2 * t));
}

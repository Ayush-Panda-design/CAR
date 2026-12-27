import * as CANNON from 'cannon-es';
import { CollisionGroups } from '../core/PhysicsWorld.js';
import { clamp, damp, lerp, moveTowards, smoothstep } from '../core/utils/math.js';
import { BoostMeter } from './BoostMeter.js';
import { Contacts } from './Contacts.js';
import { Drivetrain } from './Drivetrain.js';
import { TireVehicle } from './TireVehicle.js';

const DEGREES = Math.PI / 180;
const FRONT = [0, 1];
const REAR = [2, 3];
const AXLES = [FRONT, REAR];
const ARM = new CANNON.Vec3();
const BACKWARD = new CANNON.Vec3(0, 0, -1);

/**
 * A drivable car: chassis body, four wheels, drivetrain, steering and driving aids.
 *
 * It has no graphics. Car.js draws it. Wheels are ordered front left, front right, rear
 * left, rear right. A heading of 0 faces -Z and positive headings turn left.
 */
export class CarPhysics {
  constructor(physics, car, settings) {
    this.physics = physics;
    this.car = car;
    this.settings = settings;

    this.drivetrain = new Drivetrain(car);
    this.boost = new BoostMeter(settings.boost);
    this.body = this.createBody();
    this.vehicle = new TireVehicle({ chassisBody: this.body, tires: settings.tires, antiRoll: settings.antiRoll });
    for (let i = 0; i < 4; i += 1) this.vehicle.addTire({});

    this.forward = new CANNON.Vec3();
    this.right = new CANNON.Vec3();
    this.up = new CANNON.Vec3();
    this.force = new CANNON.Vec3();
    this.torque = new CANNON.Vec3();
    this.previousVelocity = new CANNON.Vec3();
    this.contacts = new Contacts(this.body);

    this.applySettings();
    this.resetState();
    this.vehicle.addToWorld(physics.world);
  }

  createBody() {
    return new CANNON.Body({
      mass: this.car.mass,
      material: this.physics.materials.car,
      collisionFilterGroup: CollisionGroups.CAR,
      allowSleep: false,
      linearDamping: 0,
      angularDamping: 0.02,
    });
  }

  /** The collision shape: a box for the lower body and a smaller one for the cabin. */
  buildShapes() {
    const { body } = this;
    const { dimensions, body: shape, centerOfMassHeight } = this.car;
    const { length, width, height, clearance } = dimensions;
    body.shapes.length = 0;
    body.shapeOffsets.length = 0;
    body.shapeOrientations.length = 0;
    const z = this.modelOffsetZ;
    const belt = shape.profile[4][2];
    const lower = new CANNON.Vec3(width / 2 - 0.03, (belt - clearance) / 2, length / 2 - 0.04);
    body.addShape(new CANNON.Box(lower), new CANNON.Vec3(0, (belt + clearance) / 2 - centerOfMassHeight, z));
    const { windshieldBase, rearBase, roofWidth } = shape.cabin;
    const upper = new CANNON.Vec3((width * roofWidth) / 2, (height - belt) / 2, (rearBase - windshieldBase) * 0.33);
    body.addShape(new CANNON.Box(upper), new CANNON.Vec3(0, (height + belt) / 2 - centerOfMassHeight, z + (rearBase + windshieldBase) / 2));
    body.mass = this.car.mass;
    body.updateMassProperties();
    body.updateBoundingRadius();
    body.aabbNeedsUpdate = true;
  }

  /** The middle of the wheelbase, relative to the centre of mass. */
  get modelOffsetZ() {
    const { dimensions, weightFront } = this.car;
    return dimensions.wheelbase * (weightFront - 0.5);
  }

  /** Copies the car's data to the physics objects. Call it again after changing the data. */
  applySettings() {
    const { car, body, vehicle, settings } = this;
    const { dimensions, suspension, weightFront, grip } = car;
    const gravity = Math.abs(this.physics.world.gravity.y);

    this.buildShapes();
    vehicle.wheelInfos.forEach((wheel, i) => {
      const isFront = i < 2;
      const side = i % 2 === 0 ? -1 : 1;
      const track = isFront ? dimensions.trackFront : dimensions.trackRear;
      // Springs match the weight they carry, so the car sits level.
      const loadShare = 2 * (isFront ? weightFront : 1 - weightFront);
      const sag = gravity / (4 * suspension.stiffness);
      wheel.chassisConnectionPointLocal.set(
        (side * track) / 2,
        dimensions.wheelRadius + suspension.restLength - sag - car.centerOfMassHeight,
        isFront ? -dimensions.wheelbase * (1 - weightFront) : dimensions.wheelbase * weightFront,
      );
      wheel.radius = dimensions.wheelRadius;
      wheel.suspensionStiffness = suspension.stiffness * loadShare;
      wheel.dampingCompression = suspension.dampingCompression * loadShare;
      wheel.dampingRelaxation = suspension.dampingRebound * loadShare;
      wheel.suspensionRestLength = suspension.restLength;
      wheel.maxSuspensionTravel = suspension.travel;
      wheel.maxSuspensionForce = car.mass * gravity * 2.5;

      const tire = vehicle.tires[i];
      tire.grip = isFront ? grip.front : grip.rear;
      tire.slideGrip = grip.slide;
      const drivenShare = isFront ? car.drive.frontShare : 1 - car.drive.frontShare;
      tire.inertia = 0.7 * dimensions.wheelMass * dimensions.wheelRadius ** 2 + car.drive.inertia * drivenShare;
    });

    // Air drag that balances the engine exactly at the car's top speed.
    const resistance = settings.tires.rollingResistance * car.mass * gravity;
    this.dragFactor = Math.max(0.2, (this.drivetrain.maxForceAt(car.topSpeed) - resistance) / car.topSpeed ** 2);
    const { wallFriction, restitution } = settings.collisions;
    Object.assign(this.physics.carContact, { friction: wallFriction, restitution });
  }

  resetState() {
    this.steer = 0; // smoothed input, -1 (left) to 1 (right)
    this.steerAngle = 0; // rad, positive turns left
    this.handbrake = 0; // 0 to 1, fades out after letting go
    this.reverseTimer = 0;
    this.speed = 0; // m/s, negative when reversing
    this.slideAngle = 0; // rad, positive when the car points left of where it is going
    this.drifting = 0; // 0 to 1
    this.throttle = 0;
    this.braking = 0;
    this.acceleration = 0; // m/s^2 along the car
    this.lateralAcceleration = 0; // m/s^2 to the car's right
    this.burnout = false;
    this.surfaceGrip = 1; // below 1 on a wet road
    this.impact = 0; // m/s lost in one step, for sound and camera shake
  }

  /** Puts the car upright and at rest. y is the height of the road surface. */
  place({ x, y = 0, z, heading }) {
    const { body } = this;
    body.position.set(x, y + this.car.centerOfMassHeight + this.settings.resetDropHeight, z);
    body.quaternion.setFromAxisAngle(CANNON.Vec3.UNIT_Y, heading);
    body.velocity.setZero();
    body.angularVelocity.setZero();
    body.force.setZero();
    body.torque.setZero();
    body.updateInertiaWorld(true);
    body.aabbNeedsUpdate = true;
    this.previousVelocity.setZero();
    this.vehicle.resetTires();
    this.drivetrain.reset();
    this.boost.reset();
    this.resetState();
  }

  /** Runs before each physics step. controls: { throttle, brake, steer, handbrake, boost } */
  fixedUpdate(dt, controls) {
    this.measure(dt);
    this.updateSteering(dt, controls);
    this.updateDrive(dt, controls);
    this.applyAir();
    this.applyAntiRollBars();
    if (this.settings.assists.driftAssist) this.applyDriftAssist(controls);
    if (this.settings.assists.antiRoll) this.applyAntiRollAssist();
    this.vehicle.leanAssist = this.settings.assists.antiRoll;
    this.contacts.remember();
  }

  /** Runs after the physics step. */
  afterStep() {
    this.contacts.read(this.physics.world);
  }

  measure(dt) {
    const { body, forward, right, up, previousVelocity } = this;
    body.vectorToWorldFrame(BACKWARD, forward);
    body.vectorToWorldFrame(CANNON.Vec3.UNIT_X, right);
    body.vectorToWorldFrame(CANNON.Vec3.UNIT_Y, up);

    const speed = body.velocity.dot(forward);
    this.acceleration = damp(this.acceleration, (speed - this.speed) / dt, 10, dt);
    this.speed = speed;
    const sideways = (body.velocity.dot(right) - previousVelocity.dot(right)) / dt;
    this.lateralAcceleration = damp(this.lateralAcceleration, clamp(sideways, -25, 25), 8, dt);
    this.impact = body.velocity.distanceTo(previousVelocity);
    previousVelocity.copy(body.velocity);

    const { startAngle, fullAngle, minSpeed } = this.settings.drift;
    const across = body.velocity.dot(right);
    this.slideAngle = speed > 1 ? Math.atan2(across, speed) : 0;
    const angle = Math.abs(this.slideAngle) / DEGREES;
    this.drifting = this.vehicle.numWheelsOnGround > 1
      ? smoothstep(startAngle, fullAngle, angle) * smoothstep(minSpeed * 0.6, minSpeed, speed)
      : 0;
  }

  updateSteering(dt, { steer }) {
    const { car, settings, vehicle } = this;
    const { turnRate, returnRate, speedForSlowerTurn, cornerGrip, slipAngle } = settings.steering;
    const speed = Math.abs(this.speed);

    const returning = Math.abs(steer) < Math.abs(this.steer) || steer * this.steer < 0;
    const rate = returning ? returnRate : turnRate / (1 + speed / speedForSlowerTurn);
    this.steer = moveTowards(this.steer, steer, rate * car.steering.response * dt);

    // Full lock asks for just more than the tires can give, so holding a key at speed
    // corners hard instead of scrubbing the front tires.
    const { wheelbase } = car.dimensions;
    const gravity = Math.abs(this.physics.world.gravity.y);
    const gripAngle = Math.atan((wheelbase * car.grip.front * this.surfaceGrip * gravity * cornerGrip) / Math.max(speed * speed, 1));
    const maxAngle = car.steering.maxAngle * DEGREES;
    let range = gripAngle + slipAngle * DEGREES;
    const helped = settings.assists.driftAssist ? settings.drift.counterSteer * this.drifting : 0;
    // Catching a slide takes far more lock than cornering does at the same speed.
    if (this.steer * this.slideAngle > 0) range += Math.abs(this.slideAngle) * (1 - helped);

    let angle = -this.steer * Math.min(maxAngle, range) - this.slideAngle * helped;
    this.steerAngle = clamp(angle, -maxAngle, maxAngle);
    for (const i of FRONT) vehicle.setSteeringValue(this.steerAngle, i);
  }

  updateDrive(dt, controls) {
    const { car, settings, vehicle, drivetrain } = this;
    const { tires } = vehicle;
    this.updateDirection(dt, controls);

    const isReversing = drivetrain.gear < 0;
    this.throttle = isReversing ? controls.brake : controls.throttle;
    this.braking = isReversing ? controls.throttle : controls.brake;
    if (isReversing) this.throttle *= clamp((car.reverseTopSpeed + this.speed) / 1.5, 0, 1);
    this.isBoosting = this.boost.update(dt, controls.boost && !isReversing && this.throttle > 0);

    const { engageRate, releaseRate, rearGrip } = settings.handbrake;
    this.handbrake = moveTowards(this.handbrake, controls.handbrake ? 1 : 0, (controls.handbrake ? engageRate : releaseRate) * dt);

    const { frontShare, differentialLock } = car.drive;
    const frontSpeed = (tires[0].speed + tires[1].speed) / 2;
    const rearSpeed = (tires[2].speed + tires[3].speed) / 2;
    const torque = drivetrain.update(dt, {
      throttle: this.throttle * (controls.handbrake ? 0.35 : 1),
      roadSpeed: this.speed / car.dimensions.wheelRadius,
      wheelSpeed: lerp(rearSpeed, frontSpeed, frontShare),
      torqueMultiplier: this.isBoosting ? settings.boost.torqueMultiplier : 1,
      holdGear: this.drifting > 0.3 || vehicle.numWheelsOnGround < 2,
    });

    // Holding both pedals while stopped locks the front wheels only, to spin the rear ones.
    this.burnout = !isReversing && Math.abs(this.speed) < 3 && controls.throttle > 0.6 && controls.brake > 0.6;
    const { tractionControl, antiLockBrakes } = settings.assists;
    const driveLimit = tractionControl
      ? settings.tractionControl.limit * (1 + settings.tractionControl.driftRelease * this.drifting)
      : Infinity;
    const brakeForce = this.braking * car.brakes.deceleration * car.mass;
    tires.forEach((tire, i) => {
      const isFront = i < 2;
      const brakeShare = isFront ? car.brakes.frontShare : 1 - car.brakes.frontShare;
      tire.grip = (isFront ? car.grip.front : car.grip.rear) * this.surfaceGrip;
      tire.driveTorque = (torque * (isFront ? frontShare : 1 - frontShare)) / 2;
      tire.driveLimit = this.burnout ? Infinity : driveLimit;
      tire.brakeTorque = this.burnout && !isFront ? 0 : (brakeForce * brakeShare * car.dimensions.wheelRadius) / 2;
      tire.brakeLimit = antiLockBrakes ? settings.antiLockBrakes.limit : Infinity;
      tire.handbrakeTorque = !isFront && controls.handbrake ? car.brakes.handbrakeTorque : 0;
      tire.sideGrip = isFront ? 1 : lerp(1, rearGrip, this.handbrake);
      if (settings.assists.driftAssist) tire.sideGrip *= lerp(1, settings.drift.sideGrip, this.drifting);
    });
    // The differential pulls the two wheels of a driven axle towards the same speed.
    for (const [a, b] of AXLES) {
      if (a === 0 && frontShare === 0) continue;
      const middle = (tires[a].speed + tires[b].speed) / 2;
      tires[a].speed = lerp(tires[a].speed, middle, differentialLock);
      tires[b].speed = lerp(tires[b].speed, middle, differentialLock);
    }
  }

  /** Changes between forward and reverse once the car has stopped and the pedal is held. */
  updateDirection(dt, { throttle, brake }) {
    const { drivetrain } = this;
    const { stopSpeed, holdTime } = this.settings.reverse;
    const isReversing = drivetrain.gear < 0;
    const wantsChange = isReversing ? throttle > 0.1 && brake < 0.1 : brake > 0.1 && throttle < 0.1;
    const hasStopped = isReversing ? this.speed > -stopSpeed : this.speed < stopSpeed;
    this.reverseTimer = wantsChange && hasStopped ? this.reverseTimer + dt : 0;
    if (this.reverseTimer < (isReversing ? 0.02 : holdTime)) return;
    drivetrain.engage(isReversing ? 1 : -1);
    this.reverseTimer = 0;
  }

  applyAir() {
    const { body, car, force, up } = this;
    const speed = body.velocity.length();
    body.velocity.scale(-this.dragFactor * speed, force);
    body.force.vadd(force, body.force);
    if (this.vehicle.numWheelsOnGround === 0) return;
    const limit = car.mass * Math.abs(this.physics.world.gravity.y) * this.settings.maxDownforce;
    up.scale(-Math.min(car.downforce * speed * speed, limit), force);
    body.force.vadd(force, body.force);
  }

  /** Links the two sides of each axle: the more compressed side pushes back harder. */
  applyAntiRollBars() {
    const { body, up, car, vehicle, force } = this;
    const arm = ARM;
    for (const axle of AXLES) {
      const [left, right] = axle;
      const stiffness = axle === FRONT ? car.suspension.antiRollFront : car.suspension.antiRollRear;
      const a = vehicle.wheelInfos[left];
      const b = vehicle.wheelInfos[right];
      if (!a.isInContact && !b.isInContact) continue;
      const amount = (b.suspensionLength - a.suspensionLength) * stiffness * car.mass;
      for (const [wheel, sign] of [[a, 1], [b, -1]]) {
        body.vectorToWorldFrame(wheel.chassisConnectionPointLocal, arm);
        up.scale(sign * amount, force);
        body.applyForce(force, arm);
      }
    }
  }

  /** Holds the slide near an angle set by the steering, and stops it turning into a spin. */
  applyDriftAssist({ steer, throttle }) {
    if (this.drifting === 0) return;
    const { body, force, drifting, slideAngle } = this;
    const { targetAngle, angleStrength, yawDamping, maxYawAcceleration, momentum } = this.settings.drift;
    const speed = Math.max(body.velocity.length(), 1);

    // Steering into the slide holds it. Letting go or steering against it brings the car back.
    const into = clamp(-steer * Math.sign(slideAngle), 0, 1);
    const wantedAngle = Math.sign(slideAngle) * into * targetAngle * DEGREES;
    let sideForce = 0;
    for (const tire of this.vehicle.tires) sideForce += tire.sideForce;
    const pathYawRate = -sideForce / (this.car.mass * speed); // how fast the path itself bends
    const wanted = angleStrength * (wantedAngle - slideAngle) + yawDamping * (pathYawRate - body.angularVelocity.y);
    const yaw = clamp(wanted, -maxYawAcceleration, maxYawAcceleration) * drifting;
    body.torque.y += yaw / body.invInertiaWorld.elements[4];

    // Gives back part of the speed that sliding scrubs off.
    const scrub = Math.abs(sideForce * Math.sin(slideAngle));
    body.velocity.scale((momentum * scrub * drifting * (0.5 + 0.5 * throttle)) / speed, force);
    body.force.vadd(force, body.force);
  }

  /** Pushes the car back upright when it leans too far or lands badly. */
  applyAntiRollAssist() {
    const { body, up, forward, right, torque, vehicle } = this;
    const { freeAngle, strength, damping, airDamping } = this.settings.antiRoll;
    const airborne = vehicle.numWheelsOnGround === 0;

    for (const [axis, lean] of [[forward, -right.y], [right, forward.y]]) {
      const inertia = this.inertiaAbout(axis);
      const angle = Math.asin(clamp(lean, -1, 1));
      const excess = Math.sign(angle) * Math.max(0, Math.abs(angle) - freeAngle * DEGREES);
      if (up.y < 0.1 || (excess === 0 && !airborne)) continue;
      const rate = body.angularVelocity.dot(axis);
      const amount = -strength * excess - (excess === 0 ? airDamping : damping) * rate;
      axis.scale(amount * inertia, torque);
      body.torque.vadd(torque, body.torque);
    }
  }

  inertiaAbout(axis) {
    const { inertia } = this.body;
    return Math.abs(axis.dot(this.forward)) > 0.5 ? inertia.z : inertia.x;
  }

  dispose() {
    this.vehicle.removeFromWorld(this.physics.world);
  }
}

import * as THREE from 'three';
import { lerp } from '../core/utils/math.js';
import { BodyMotion } from './BodyMotion.js';
import { CarModel } from './CarModel.js';
import { CarPhysics } from './CarPhysics.js';
import { Damage } from './Damage.js';
import { REFLECT_DETAIL_LAYER, WetReflections } from '../world/WetReflections.js';

const REFERENCE_STIFFNESS = 40; // suspension stiffness at which the body moves the standard amount

/**
 * The player's car: physics plus looks. Positions and angles from the last two physics steps
 * are blended, so motion is smooth at any display rate.
 */
export class Car {
  constructor({ id, data, settings, motion, physics, scene, materials, environment }) {
    this.id = id;
    this.data = data;
    this.settings = settings;
    this.physics = new CarPhysics(physics, data, settings);
    this.environment = environment;
    this.scene = scene;
    this.materials = materials;
    this.current = createState();
    this.previous = createState();
    /** Interpolated state for this frame. The camera and HUD read this. */
    this.view = {
      position: new THREE.Vector3(), // on the ground, under the centre of mass
      quaternion: new THREE.Quaternion(),
      velocity: new THREE.Vector3(),
      heading: 0,
      speed: 0,
      acceleration: 0,
      impact: 0,
      slideAngle: 0,
    };
    this.forward = new THREE.Vector3();
    this.bodyMotion = new BodyMotion(motion);
    this.motionSettings = motion;
    this.damage = new Damage();
    this.createModel();
  }

  createModel() {
    this.model?.dispose();
    this.model = new CarModel(this.data, this.materials, this.environment.texture);
    WetReflections.include(this.model.root, REFLECT_DETAIL_LAYER);
    this.damage.attach(this.model);
    this.scene.add(this.model.root);
  }

  /** Applies edited car data. Changes to shapes and colours need the model rebuilt. */
  refresh({ rebuildModel = false } = {}) {
    this.physics.applySettings();
    if (rebuildModel) this.createModel();
  }

  place(position) {
    this.physics.place(position);
    this.bodyMotion.reset();
    this.capture(this.current);
    copyState(this.previous, this.current);
    this.update(0, 1);
  }

  /** Runs before the physics step. */
  fixedUpdate(dt, controls) {
    this.physics.fixedUpdate(dt, controls);
  }

  /** Runs after the physics step. */
  afterStep() {
    this.physics.afterStep();
    copyState(this.previous, this.current);
    this.capture(this.current);
  }

  capture(state) {
    const { body, vehicle, steerAngle } = this.physics;
    state.position.copy(body.position);
    state.quaternion.copy(body.quaternion);
    state.velocity.copy(body.velocity);
    vehicle.wheelInfos.forEach((wheel, i) => {
      // Height of the hub below the centre of mass.
      state.hubs[i] = wheel.chassisConnectionPointLocal.y - (wheel.isInContact ? wheel.suspensionLength : wheel.suspensionRestLength);
      state.spins[i] = vehicle.tires[i].angle;
    });
    state.steer = steerAngle;
  }

  /** lights: the CarLights state. Left out when only the position changed. */
  update(dt, alpha, lights) {
    const { previous, current, view, physics, data, model } = this;
    view.position.lerpVectors(previous.position, current.position, alpha);
    view.quaternion.slerpQuaternions(previous.quaternion, current.quaternion, alpha);
    view.velocity.lerpVectors(previous.velocity, current.velocity, alpha);

    model.root.position.copy(view.position);
    model.root.quaternion.copy(view.quaternion);
    model.chassis.position.set(0, -data.centerOfMassHeight, physics.modelOffsetZ);

    const steer = lerp(previous.steer, current.steer, alpha);
    model.wheels.forEach(({ pivot, spin }, i) => {
      const local = physics.vehicle.wheelInfos[i].chassisConnectionPointLocal;
      const hub = lerp(previous.hubs[i], current.hubs[i], alpha);
      pivot.position.set(local.x, hub + data.centerOfMassHeight, local.z - physics.modelOffsetZ);
      pivot.rotation.y = i < 2 ? steer : 0;
      spin.rotation.x = -lerp(previous.spins[i], current.spins[i], alpha);
    });
    if (lights) model.setLights(lights);

    const softness = Math.sqrt(REFERENCE_STIFFNESS / data.suspension.stiffness);
    this.bodyMotion.update(dt, model.tilt, physics.acceleration, physics.lateralAcceleration, softness);
    model.body.position.y = -this.motionSettings.pivotHeight;
    if (model.steeringWheel) {
      model.steeringWheel.rotation.z = steer * this.motionSettings.steeringWheelRatio;
    }

    this.forward.set(0, 0, -1).applyQuaternion(view.quaternion);
    view.heading = Math.atan2(-this.forward.x, -this.forward.z);
    view.position.y -= data.centerOfMassHeight;
    view.speed = view.velocity.dot(this.forward);
    view.acceleration = physics.acceleration;
    view.impact = physics.impact;
    view.slideAngle = physics.slideAngle;
  }

  dispose() {
    this.model.dispose();
    this.physics.dispose();
  }
}

function createState() {
  return {
    position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), velocity: new THREE.Vector3(),
    hubs: [0, 0, 0, 0], spins: [0, 0, 0, 0], steer: 0,
  };
}

function copyState(target, source) {
  target.position.copy(source.position);
  target.quaternion.copy(source.quaternion);
  target.velocity.copy(source.velocity);
  for (let i = 0; i < 4; i += 1) {
    target.hubs[i] = source.hubs[i];
    target.spins[i] = source.spins[i];
  }
  target.steer = source.steer;
}

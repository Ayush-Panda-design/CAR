import * as THREE from 'three';
import { clamp, damp, lerp } from './utils/math.js';

const SPRING_STEP = 1 / 120; // s, springs are advanced in steps no longer than this

/**
 * The driving cameras: chase, close chase, hood and cinematic orbit.
 *
 * The camera's place is worked out relative to the car each frame, and only the offsets are
 * sprung. The car therefore never jitters on screen at uneven frame rates.
 */
export class CameraRig {
  /** castRay(from, to): distance to the first wall between two points, or null. */
  constructor(settings, castRay = () => null) {
    this.settings = settings;
    this.castRay = castRay;
    this.camera = new THREE.PerspectiveCamera(settings.speed.fov, 1, settings.near, settings.far);
    this.mode = settings.modes[0];

    this.yaw = { value: 0, velocity: 0 };
    this.lag = { value: 0, velocity: 0 };
    this.height = { value: 0, velocity: 0 };
    this.lookAhead = new THREE.Vector3();
    this.speedFactor = 0;
    this.boostFactor = 0;
    this.reach = Infinity; // how far out walls currently allow the camera
    this.orbit = 0;
    this.time = 0;
    this.shake = 0;

    this.pivot = new THREE.Vector3();
    this.wanted = new THREE.Vector3();
    this.direction = new THREE.Vector3();
    this.side = new THREE.Vector3();
    this.from = new THREE.Vector3();
    this.to = new THREE.Vector3();
    this.lookTarget = new THREE.Vector3();
    this.tilt = new THREE.Quaternion();
  }

  nextMode() {
    const { modes } = this.settings;
    this.mode = modes[(modes.indexOf(this.mode) + 1) % modes.length];
    this.reach = Infinity;
    return this.mode;
  }

  /** Jumps straight to the car, for spawns, resets and leaving the free camera. */
  snapTo(car) {
    Object.assign(this.yaw, { value: car.heading, velocity: 0 });
    Object.assign(this.lag, { value: 0, velocity: 0 });
    Object.assign(this.height, { value: car.position.y, velocity: 0 });
    this.lookAhead.set(0, 0, 0);
    this.speedFactor = 0;
    this.boostFactor = 0;
    this.reach = Infinity;
    this.shake = 0;
    this.update(0, car);
  }

  /** Shakes the view, by up to the configured limit. amount is in metres. */
  kick(amount) {
    this.shake = Math.min(this.settings.shake.max, this.shake + amount);
  }

  /** car: the interpolated view from Car.js, plus `boosting` and `hoodPoint`. */
  update(dt, car) {
    const { speed, shake } = this.settings;
    this.time += dt;
    this.speedFactor = damp(this.speedFactor, clamp(Math.abs(car.speed) / speed.referenceSpeed, 0, 1), speed.smoothing, dt);
    this.boostFactor = damp(this.boostFactor, car.boosting ? 1 : 0, speed.smoothing * 2, dt);
    this.shake = damp(this.shake, 0, shake.decay, dt);
    this.followSprings(dt, car);

    if (this.mode === 'hood') this.placeOnHood(car);
    else if (this.mode === 'cinematic') this.placeInOrbit(dt, car);
    else this.placeBehind(dt, car, this.settings[this.mode]);

    if (this.shake > 0.001) {
      this.camera.position.x += Math.sin(this.time * 71) * this.shake * 0.5;
      this.camera.position.y += Math.sin(this.time * 89) * this.shake * 0.5;
    }
  }

  followSprings(dt, car) {
    const { follow } = this.settings;

    // Look between where the car points and where it is going, which shows off drifts.
    let targetYaw = car.heading;
    const travelling = Math.hypot(car.velocity.x, car.velocity.z);
    if (car.speed > 3) {
      const travelYaw = Math.atan2(-car.velocity.x, -car.velocity.z);
      targetYaw += wrapAngle(travelYaw - car.heading) * follow.velocityShare * clamp((travelling - 3) / 6, 0, 1);
    }
    const lagTarget = clamp(car.acceleration * follow.lagPerAcceleration, -follow.maxLag, follow.maxLag);

    for (let left = dt; left > 0; left -= SPRING_STEP) {
      const step = Math.min(left, SPRING_STEP);
      spring(this.yaw, wrapAngle(targetYaw - this.yaw.value), follow.yawStiffness, follow.yawDamping, step);
      spring(this.lag, lagTarget - this.lag.value, follow.lagStiffness, 1, step);
      spring(this.height, car.position.y - this.height.value, follow.heightStiffness, 1, step);
    }

    this.wanted.set(car.velocity.x, 0, car.velocity.z).multiplyScalar(follow.lookAheadTime).clampLength(0, follow.maxLookAhead);
    for (const axis of ['x', 'z']) {
      this.lookAhead[axis] = damp(this.lookAhead[axis], this.wanted[axis], follow.lookAheadSmoothing, dt);
    }
  }

  placeBehind(dt, car, shot) {
    const { speed, collision } = this.settings;
    const forwardX = -Math.sin(this.yaw.value);
    const forwardZ = -Math.cos(this.yaw.value);
    const distance = shot.distance + speed.extraDistance * this.speedFactor + this.lag.value;

    this.pivot.set(car.position.x, car.position.y + collision.pivotHeight, car.position.z);
    this.wanted.set(
      car.position.x - forwardX * distance,
      this.height.value + shot.height,
      car.position.z - forwardZ * distance,
    );
    this.pullIn(dt);
    this.lookTarget.set(
      car.position.x + forwardX * shot.lookForward + this.lookAhead.x,
      this.height.value + shot.lookHeight,
      car.position.z + forwardZ * shot.lookForward + this.lookAhead.z,
    );
    this.camera.lookAt(this.lookTarget);
    this.setFov(lerp(speed.fov, speed.fovAtSpeed, this.speedFactor) + speed.boostFov * this.boostFactor);
  }

  placeInOrbit(dt, car) {
    const { cinematic, collision } = this.settings;
    this.orbit += cinematic.orbitSpeed * dt;
    this.pivot.set(car.position.x, car.position.y + collision.pivotHeight, car.position.z);
    this.wanted.set(
      car.position.x + Math.sin(this.orbit) * cinematic.distance,
      this.height.value + cinematic.height + Math.sin(this.orbit * 0.7) * cinematic.heightSwing,
      car.position.z + Math.cos(this.orbit) * cinematic.distance,
    );
    this.pullIn(dt);
    this.lookTarget.set(car.position.x, this.height.value + 0.8, car.position.z);
    this.camera.lookAt(this.lookTarget);
    this.setFov(cinematic.fov);
  }

  placeOnHood(car) {
    const { hood, speed } = this.settings;
    this.camera.position.copy(car.hoodPoint);
    this.tilt.setFromAxisAngle(this.side.set(1, 0, 0), THREE.MathUtils.degToRad(hood.pitch));
    this.camera.quaternion.copy(car.quaternion).multiply(this.tilt);
    this.setFov(lerp(hood.fov, hood.fovAtSpeed, this.speedFactor) + speed.boostFov * this.boostFactor);
  }

  /** Puts the camera at `wanted`, or closer to the car if a wall is in the way. */
  pullIn(dt) {
    const { margin, width, minDistance, releaseRate } = this.settings.collision;
    this.direction.subVectors(this.wanted, this.pivot);
    const length = this.direction.length();
    this.direction.divideScalar(length);
    this.side.set(-this.direction.z, 0, this.direction.x).normalize().multiplyScalar(width);

    let allowed = length;
    for (const offset of [0, -1, 1]) {
      this.from.copy(this.pivot);
      this.to.copy(this.wanted).addScaledVector(this.side, offset).addScaledVector(this.direction, margin);
      const hit = this.castRay(this.from, this.to);
      if (hit !== null) allowed = Math.min(allowed, hit - margin);
    }
    allowed = Math.max(allowed, minDistance);
    // In at once, so a wall is never seen through, and back out gently.
    this.reach = allowed < this.reach ? allowed : damp(this.reach, allowed, releaseRate, dt);
    this.camera.position.copy(this.pivot).addScaledVector(this.direction, Math.min(this.reach, length));
  }

  /** Also picks up edits to the near and far planes. */
  setFov(fov) {
    const { camera, settings } = this;
    if (Math.abs(camera.fov - fov) < 0.01 && camera.near === settings.near && camera.far === settings.far) return;
    Object.assign(camera, { fov, near: settings.near, far: settings.far });
    camera.updateProjectionMatrix();
  }
}

function spring(state, offset, stiffness, damping, dt) {
  state.velocity += (stiffness * offset - 2 * damping * Math.sqrt(stiffness) * state.velocity) * dt;
  state.value += state.velocity * dt;
}

/** The same angle, between -PI and PI. */
function wrapAngle(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

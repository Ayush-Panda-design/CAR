import * as CANNON from 'cannon-es';

/** Bit flags that let ray casts skip cars. */
export const CollisionGroups = Object.freeze({ STATIC: 1, CAR: 2 });

/** Owns the cannon-es world. Stepped once per fixed update by the game loop. */
export class PhysicsWorld {
  constructor(settings) {
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, settings.gravity, 0) });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true;

    this.materials = { city: new CANNON.Material('city'), car: new CANNON.Material('car') };
    /** How cars slide along and bounce off the city. */
    this.carContact = new CANNON.ContactMaterial(this.materials.car, this.materials.city, {
      friction: 0.1, restitution: 0.1,
    });
    this.world.addContactMaterial(this.carContact);

    this.rayFrom = new CANNON.Vec3();
    this.rayTo = new CANNON.Vec3();
    this.rayResult = new CANNON.RaycastResult();
    this.rayOptions = { collisionFilterMask: CollisionGroups.STATIC, skipBackfaces: true };
  }

  step(dt) {
    this.world.step(dt);
  }

  /** Distance from one point to the first static surface on the way to another, or null. */
  castRay(from, to) {
    this.rayFrom.copy(from);
    this.rayTo.copy(to);
    this.rayResult.reset();
    const hit = this.world.raycastClosest(this.rayFrom, this.rayTo, this.rayOptions, this.rayResult);
    return hit ? this.rayResult.distance : null;
  }

  dispose() {
    for (const body of [...this.world.bodies]) this.world.removeBody(body);
  }
}

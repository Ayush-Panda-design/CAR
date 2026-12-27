import * as CANNON from 'cannon-es';

/**
 * What the car's body is touching: the hardest hit and the fastest scrape of one physics
 * step. cannon only announces a contact when it begins, so the contact list is read instead,
 * with the velocity from before the solver stopped the car.
 */
export class Contacts {
  constructor(body) {
    this.body = body;
    this.velocity = new CANNON.Vec3();
    this.spin = new CANNON.Vec3();
    this.position = new CANNON.Vec3();
    this.orientation = new CANNON.Quaternion();
    this.arm = new CANNON.Vec3();
    this.pointVelocity = new CANNON.Vec3();
    this.normal = new CANNON.Vec3();
    this.inverse = new CANNON.Quaternion();

    this.hit = createRecord();
    this.scrape = createRecord();
  }

  /** Call before the physics step. */
  remember() {
    this.velocity.copy(this.body.velocity);
    this.spin.copy(this.body.angularVelocity);
    this.position.copy(this.body.position);
    this.orientation.copy(this.body.quaternion);
  }

  /** Call after the physics step. */
  read(world) {
    this.hit.speed = 0;
    this.scrape.speed = 0;
    for (let i = 0; i < world.contacts.length; i += 1) {
      const contact = world.contacts[i];
      const first = contact.bi === this.body;
      if (!first && contact.bj !== this.body) continue;

      const arm = first ? contact.ri : contact.rj;
      // Normal pointing from the car into the obstacle.
      this.normal.copy(contact.ni);
      if (!first) this.normal.negate(this.normal);

      this.spin.cross(arm, this.pointVelocity);
      this.pointVelocity.vadd(this.velocity, this.pointVelocity);
      const into = this.pointVelocity.dot(this.normal);
      const along = Math.sqrt(Math.max(0, this.pointVelocity.lengthSquared() - into * into));
      const ground = Math.abs(this.normal.y) > 0.7;
      if (into > this.hit.speed) this.store(this.hit, arm, into, ground);
      if (!ground && along > this.scrape.speed) this.store(this.scrape, arm, along, ground);
    }
  }

  store(record, arm, speed, ground) {
    record.speed = speed;
    record.ground = ground;
    this.position.vadd(arm, record.point);
    record.normal.copy(this.normal);
    record.velocity.copy(this.pointVelocity);
    this.orientation.conjugate(this.inverse);
    this.inverse.vmult(arm, record.local);
    this.inverse.vmult(this.normal, record.localNormal);
  }
}

function createRecord() {
  return {
    speed: 0, // m/s into the obstacle for hits, along it for scrapes
    ground: false,
    point: new CANNON.Vec3(), // world
    normal: new CANNON.Vec3(),
    velocity: new CANNON.Vec3(),
    local: new CANNON.Vec3(), // relative to the centre of mass, in the car's own axes
    localNormal: new CANNON.Vec3(),
  };
}

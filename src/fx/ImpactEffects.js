import * as THREE from 'three';

/**
 * Sparks, camera shake and damage from the car's body hitting or scraping things. Runs after
 * every physics step, so that no hit is missed.
 */
export class ImpactEffects {
  constructor(settings, pool, cameraRig) {
    this.settings = settings;
    this.pool = pool;
    this.cameraRig = cameraRig;
    this.cooldown = 0;
    this.debt = 0;
    this.spec = {
      life: 0.6, size: 0.095, endSize: 0.035, opacity: 1,
      color: new THREE.Color(2.6, 0.65, 0.03), // above 1, so that they stay bright in daylight
      drag: 1.4, gravity: 12, windShare: 0, streak: 0.06, solid: true,
    };
    this.point = new THREE.Vector3();
    this.direction = new THREE.Vector3();
  }

  fixedUpdate(dt, car) {
    const { sparks, collisions } = this.settings;
    const { hit, scrape } = car.physics.contacts;
    const ground = car.view.position.y;
    this.cooldown = Math.max(0, this.cooldown - dt);

    if (hit.speed > collisions.minSpeed && this.cooldown === 0) {
      this.cooldown = collisions.cooldown;
      this.cameraRig.kick(hit.speed * collisions.shake);
      const count = Math.min(sparks.max, Math.round((hit.speed - collisions.minSpeed) * sparks.perImpact) + 6);
      for (let i = 0; i < count; i += 1) this.spark(hit, ground, 0.5 + hit.speed * 0.22);
      // Landing on the road has to be harder before it bends anything.
      const threshold = collisions.dentSpeed * (hit.ground ? 2 : 1);
      if (hit.speed > threshold) this.damage(car, hit, hit.speed - threshold);
    }

    if (scrape.speed > sparks.minScrapeSpeed) {
      this.debt += Math.min(12, scrape.speed) * sparks.scrapeRate * dt;
      while (this.debt >= 1) {
        this.debt -= 1;
        this.spark(scrape, ground, 1.5);
      }
    }
  }

  spark(record, ground, burst) {
    const { point, velocity, normal } = record;
    // Sparks are dragged along with the car and thrown back off the surface.
    const off = 1 + Math.random() * burst;
    this.pool.emit(
      this.spec, point.x - normal.x * 0.12, Math.max(point.y, ground + 0.08), point.z - normal.z * 0.12,
      velocity.x * 0.35 - normal.x * off + (Math.random() - 0.5) * burst * 1.6,
      Math.random() * (1.5 + burst),
      velocity.z * 0.35 - normal.z * off + (Math.random() - 0.5) * burst * 1.6,
      ground,
    );
  }

  damage(car, hit, excess) {
    const { collisions } = this.settings;
    const { damage, model } = car;
    // From the centre of mass to the body's own coordinates.
    this.point.copy(hit.local).sub(model.chassis.position);
    this.direction.copy(hit.localNormal).negate();
    damage.dent(this.point, this.direction, Math.min(collisions.maxDent, excess * collisions.dentPerSpeed + 0.03), collisions.dentRadius, collisions.maxDent * 1.4);
    damage.add(excess * collisions.damagePerSpeed);
    if (hit.speed > collisions.crackSpeed) damage.crack();
  }
}

import * as THREE from 'three';

/** Steam rising from some of the manholes near the camera. */
export class SteamVents {
  constructor(settings, manholes, pool) {
    this.settings = settings;
    this.pool = pool;
    // Every n-th cover in a scrambled order, so the choice is the same on every visit.
    this.vents = manholes.filter(({ pick }) => pick < settings.share)
      .map(({ x, y, z }) => ({ x, y, z, wait: Math.random() }));
    this.spec = {
      life: settings.life, size: settings.size, endSize: settings.endSize, opacity: settings.opacity,
      color: new THREE.Color(0.92, 0.93, 0.95), drag: 0.35, gravity: 0, windShare: 1.6, streak: 0,
    };
  }

  update(dt, camera) {
    const { range, rate, rise, life, size, endSize, opacity } = this.settings;
    this.spec.life = life;
    this.spec.size = size;
    this.spec.endSize = endSize;
    this.spec.opacity = opacity;
    const reach = range * range;
    for (let i = 0; i < this.vents.length; i += 1) {
      const vent = this.vents[i];
      const dx = vent.x - camera.position.x;
      const dz = vent.z - camera.position.z;
      if (dx * dx + dz * dz > reach) continue;
      vent.wait -= dt * rate;
      if (vent.wait > 0) continue;
      vent.wait += 1;
      this.pool.emit(
        this.spec,
        vent.x + (Math.random() - 0.5) * 0.5, vent.y + 0.15, vent.z + (Math.random() - 0.5) * 0.5,
        (Math.random() - 0.5) * 0.3, rise * (0.7 + Math.random() * 0.6), (Math.random() - 0.5) * 0.3,
        vent.y,
      );
    }
  }
}

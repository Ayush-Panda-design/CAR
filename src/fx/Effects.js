import * as THREE from 'three';
import { createBillboardMaterial, BillboardBatch, ParticlePool } from './Billboards.js';
import { CarLamps } from './CarLamps.js';
import { ExhaustEffects } from './ExhaustEffects.js';
import { ImpactEffects } from './ImpactEffects.js';
import { Rain } from './Rain.js';
import { SkidMarks } from './SkidMarks.js';
import { SpeedLines } from './SpeedLines.js';
import { SteamVents } from './SteamVents.js';
import { TireEffects } from './TireEffects.js';

const POOL_SIZES = { smoke: 520, steam: 320, sparks: 260 };

/** Owns every effect and feeds them from the car. All buffers are made once, here. */
export class Effects {
  constructor({ settings, scene, uniforms, manholes, cameraRig, weather }) {
    this.scene = scene;
    this.weather = weather;
    this.head = { position: new THREE.Vector3(), direction: new THREE.Vector3() };
    // The brake lamps tint the smoke behind the car.
    this.glow = { uGlowPosition: { value: new THREE.Vector3(0, -100, 0) }, uGlowColor: { value: new THREE.Color(0, 0, 0) } };
    const noGlow = { uGlowPosition: { value: new THREE.Vector3(0, -100, 0) }, uGlowColor: { value: new THREE.Color(0, 0, 0) } };
    const wind = settings.wind;

    this.smoke = new ParticlePool(POOL_SIZES.smoke, createBillboardMaterial(uniforms, this.glow, { lit: true }), wind);
    this.steam = new ParticlePool(POOL_SIZES.steam, createBillboardMaterial(uniforms, noGlow, { lit: true }), wind);
    this.sparks = new ParticlePool(POOL_SIZES.sparks, createBillboardMaterial(uniforms, noGlow, { streak: true, pull: 0.25 }), wind);
    this.flashes = new BillboardBatch(4, createBillboardMaterial(uniforms, noGlow, { additive: true, pull: 0.2 }));
    this.marks = new SkidMarks(settings.skidMarks, uniforms);
    this.speedLines = new SpeedLines(settings.speedLines, uniforms);
    scene.add(this.smoke.mesh, this.steam.mesh, this.sparks.mesh, this.flashes.mesh, this.marks.mesh, this.speedLines.mesh);

    this.lamps = new CarLamps(settings, scene, uniforms, noGlow);
    this.tires = new TireEffects(settings.smoke, settings.skidMarks, this.marks, this.smoke);
    this.exhaust = new ExhaustEffects(settings, this.smoke, this.flashes);
    this.impacts = new ImpactEffects(settings, this.sparks, cameraRig);
    this.steamVents = new SteamVents(settings.steam, manholes, this.steam);
    this.rain = new Rain(weather.settings.rain, scene, uniforms);
  }

  /** Particle and drop counts of a graphics preset. */
  setQuality({ particleShare, rainDrops, splashes }) {
    for (const pool of [this.smoke, this.steam, this.sparks]) pool.setShare(particleShare);
    this.rain.setLimits(rainDrops, splashes);
  }

  /** Runs after each physics step. */
  fixedUpdate(dt, car) {
    this.impacts.fixedUpdate(dt, car);
  }

  /** Runs once per frame, after the car and the camera have moved. */
  update(dt, car, lights, camera) {
    const { anchors } = car.model;
    car.model.root.updateMatrixWorld(true);
    camera.updateMatrixWorld();

    this.tires.update(dt, car, this.weather.wetness);
    this.exhaust.update(dt, car, anchors.exhausts);
    this.lamps.update(car.model, anchors, lights, camera);
    this.glow.uGlowPosition.value.copy(anchors.tail[0]).add(anchors.tail[1]).multiplyScalar(0.5).applyMatrix4(car.model.body.matrixWorld);
    this.glow.uGlowColor.value.setRGB(1, 0.06, 0.02).multiplyScalar(lights.braking ? 1.6 : lights.head ? 0.5 : 0);
    this.speedLines.update(dt, car.physics.boost.active, car.physics.speed);
    this.head.position.copy(anchors.head[0]).add(anchors.head[1]).multiplyScalar(0.5).applyMatrix4(car.model.body.matrixWorld);
    this.head.direction.set(0, -0.08, -1).transformDirection(car.model.body.matrixWorld);
    this.updateAmbient(dt, camera, lights.head ? this.head : null);
  }

  /** Effects that carry on while the car is not being driven. */
  updateAmbient(dt, camera, head = null) {
    this.rain.update(dt, camera, this.weather.current.rain, head);
    this.steamVents.update(dt, camera);
    this.smoke.update(dt);
    this.steam.update(dt);
    this.sparks.update(dt);
  }

  dispose() {
    for (const part of [this.smoke, this.steam, this.sparks, this.flashes, this.marks, this.speedLines, this.lamps, this.rain]) part.dispose();
  }
}

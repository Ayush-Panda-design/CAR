import * as THREE from 'three';
import { config } from './config/index.js';
import { AssetLoader } from './AssetLoader.js';
import { CameraRig } from './CameraRig.js';
import { EventBus } from './EventBus.js';
import { Events } from './events.js';
import { FreeCamera } from './FreeCamera.js';
import { GameLoop } from './GameLoop.js';
import { Input } from './Input.js';
import { PhysicsWorld } from './PhysicsWorld.js';
import { QualityManager } from './QualityManager.js';
import { Renderer } from './Renderer.js';
import { Effects } from '../fx/Effects.js';
import { DebugPanel } from '../ui/DebugPanel.js';
import { DriveHud } from '../ui/DriveHud.js';
import { LoadingScreen } from '../ui/screens/LoadingScreen.js';
import { SettingsPanel } from '../ui/SettingsPanel.js';
import { StatsOverlay } from '../ui/StatsOverlay.js';
import { Car } from '../vehicle/Car.js';
import { CarLights } from '../vehicle/CarLights.js';
import { EnvironmentMap } from '../world/EnvironmentMap.js';
import { SkyAndSun } from '../world/SkyAndSun.js';
import { StreetLights } from '../world/StreetLights.js';
import { Weather } from '../world/Weather.js';
import { REFLECT_LAYER, WetReflections } from '../world/WetReflections.js';
import { World } from '../world/World.js';

/** Creates every system, connects them, and defines the order they run in. */
export class Game {
  constructor({ container, loadingRoot }) {
    this.container = container;
    this.bus = new EventBus();
    this.loadingScreen = new LoadingScreen(loadingRoot, this.bus, config.ui.loading);
    this.assets = new AssetLoader(this.bus);
    this.quality = new QualityManager(config.graphics, this.bus);
    this.scene = new THREE.Scene();
    this.focus = new THREE.Vector3();
    this.car = null;
    this.loop = new GameLoop(config.physics, {
      beginFrame: () => this.beginFrame(),
      fixedUpdate: (dt) => this.fixedUpdate(dt),
      update: (dt, alpha) => this.update(dt, alpha),
      render: () => this.render(),
      endFrame: () => this.endFrame(),
    });
  }

  /** Loads everything and starts the loop. Failures are shown on the loading screen. */
  async start() {
    try {
      await this.assets.run(this.createSetupTasks());
      await this.assets.run([...this.world.createLoadingTasks(), ...this.createFinalTasks()]);
    } catch (error) {
      console.error(error);
      this.loadingScreen.showError(`The game could not start. ${error.message}`);
      return;
    }
    this.loop.start();
    this.bus.emit(Events.GAME_READY);
  }

  createSetupTasks() {
    return [
      {
        label: 'Mixing concrete',
        run: () => {
          this.input = new Input(config.input);
          this.cameraRig = new CameraRig(config.camera, (from, to) => this.physics.castRay(from, to));
          this.renderer = new Renderer({
            settings: config.graphics.renderer,
            post: config.graphics.post,
            quality: this.quality,
            container: this.container,
            scene: this.scene,
            camera: this.cameraRig.camera,
            bus: this.bus,
          });
          this.freeCamera = new FreeCamera(
            config.camera.free, this.cameraRig.camera, this.renderer.webgl.domElement,
          );
          this.physics = new PhysicsWorld(config.physics);
          this.world = new World({
            scene: this.scene,
            webgl: this.renderer.webgl,
            physics: this.physics,
            config: config.world,
            quality: this.quality,
            bus: this.bus,
          });
          this.weather = new Weather(config.weather);
          this.skyAndSun = new SkyAndSun({
            scene: this.scene,
            webgl: this.renderer.webgl,
            settings: config.graphics,
            time: config.time,
            weather: this.weather,
            weatherSettings: config.weather,
            quality: this.quality,
            uniforms: this.world.uniforms,
          });
        },
      },
    ];
  }

  createFinalTasks() {
    return [
      {
        label: 'Parking the car',
        run: async () => {
          this.environmentMap = new EnvironmentMap(this.renderer.webgl, this.assets.manager);
          await this.environmentMap.load(this.skyAndSun.environment, this.weather.current.overcast);
          this.streetLights = new StreetLights({
            scene: this.scene,
            settings: config.graphics.streetLights,
            lamps: this.world.lampHeads,
            uniforms: this.world.uniforms,
          });
          this.reflections = new WetReflections(this.renderer.webgl, this.scene, this.world.uniforms);
          WetReflections.include(this.skyAndSun.sky);
          this.hud = new DriveHud(this.container, config.ui.hud);
          this.lights = new CarLights(config.fx.lights);
          this.effects = new Effects({
            settings: config.fx,
            scene: this.scene,
            uniforms: this.world.uniforms,
            manholes: this.world.manholes,
            cameraRig: this.cameraRig,
            weather: this.weather,
          });
          this.applyQuality();
          this.unsubscribers = [
            this.bus.on(Events.QUALITY_CHANGED, () => this.applyQuality()),
            this.bus.on(Events.RENDERER_RESIZED, () => this.sizeReflections()),
          ];
          this.spawnCar(config.vehicle.startCar, this.world.getSpawnPoint(config.vehicle.spawn));
          this.updateWorld(0);
        },
      },
      {
        label: 'Setting up tools',
        run: () => {
          this.stats = new StatsOverlay(this.container);
          this.settingsPanel = new SettingsPanel({
            container: this.container,
            skyAndSun: this.skyAndSun,
            weather: this.weather,
            quality: this.quality,
            bus: this.bus,
          });
          this.debugPanel = new DebugPanel({
            config,
            renderer: this.renderer,
            quality: this.quality,
            skyAndSun: this.skyAndSun,
            weather: this.weather,
            bus: this.bus,
            getCar: () => this.car,
            selectCar: (id) => this.selectCar(id),
          });
        },
      },
      {
        label: 'Compiling shaders',
        run: () => {
          // Every light also lights the reflection, so both renders share their shaders.
          this.scene.traverse((object) => {
            if (object.isLight) object.layers.enable(REFLECT_LAYER);
          });
          return this.renderer.compile();
        },
      },
    ];
  }

  /** Creates a car at a place: { x, y, z, heading }. */
  spawnCar(id, position) {
    this.car?.dispose();
    this.world.fixedUpdate(position);
    this.car = new Car({
      id,
      data: config.cars[id],
      settings: config.vehicle,
      motion: config.fx.bodyMotion,
      physics: this.physics,
      scene: this.scene,
      materials: this.world.materials,
      environment: this.environmentMap,
    });
    this.car.place(position);
    this.hoodPoint = new THREE.Vector3();
    this.cameraRig.snapTo(this.cameraTarget());
  }

  /** Swaps the car being driven, keeping its place on the road. */
  selectCar(id) {
    if (this.car.id === id) return;
    const { position, heading } = this.car.view;
    this.spawnCar(id, this.world.getResetPoint(position, heading));
    this.debugPanel.rebuildCar();
    this.hud.announce(this.car.data.name);
  }

  resetCar() {
    const { position, heading } = this.car.view;
    this.car.place(this.world.getResetPoint(position, heading));
    if (!this.freeCamera.enabled) this.cameraRig.snapTo(this.cameraTarget());
  }

  /** What the camera follows: the car's view, plus the few extras the camera needs. */
  cameraTarget() {
    const { view, data, physics } = this.car;
    const { y, z } = data.hoodCamera;
    this.hoodPoint.set(0, y - data.centerOfMassHeight, z + physics.modelOffsetZ).applyQuaternion(view.quaternion).add(view.position);
    this.hoodPoint.y += data.centerOfMassHeight;
    return Object.assign(view, { hoodPoint: this.hoodPoint, boosting: physics.boost.active });
  }

  readControls() {
    const { input } = this;
    return {
      throttle: input.throttle,
      brake: input.brake,
      steer: input.steer,
      handbrake: input.isDown('handbrake'),
      boost: input.isDown('boost'),
    };
  }

  beginFrame() {
    this.stats.begin();
    this.input.beginFrame();
  }

  fixedUpdate(dt) {
    this.input.beginFixedStep();
    // The free camera borrows the driving keys, so the car waits while it is on.
    if (!this.freeCamera.enabled) {
      this.car.physics.surfaceGrip = this.weather.grip;
      this.car.fixedUpdate(dt, this.readControls());
      this.world.fixedUpdate(this.car.physics.body.position);
      this.physics.step(dt);
      this.car.afterStep();
      this.effects.fixedUpdate(dt, this.car);
      if (this.car.physics.body.position.y < config.vehicle.waterResetHeight) this.resetCar();
    }
    this.input.endFixedStep();
  }

  update(dt, alpha) {
    this.handleShortcuts();
    this.weather.update(dt);
    if (this.freeCamera.enabled) {
      this.freeCamera.update(dt, this.input);
      this.effects.updateAmbient(dt, this.cameraRig.camera);
    } else {
      this.lights.update(dt, this.car.physics, this.skyAndSun.environment.night);
      this.car.update(dt, alpha, this.lights.state);
      this.cameraRig.update(dt, this.cameraTarget());
      this.effects.update(dt, this.car, this.lights.state, this.cameraRig.camera);
      this.hud.update(dt, this.car);
    }
    this.updateWorld(dt);
    this.settingsPanel.update();

    // Water collects on the screen only when looking through the windscreen.
    const hood = !this.freeCamera.enabled && this.cameraRig.mode === 'hood';
    const drops = hood ? this.weather.current.rain * config.weather.lensDrops : 0;
    this.renderer.post.update(dt, this.skyAndSun.environment, drops);
  }

  render() {
    this.renderer.webgl.info.reset();
    this.reflections.render(this.cameraRig.camera, this.weather.wetness);
    this.renderer.render();
  }

  applyQuality() {
    const { preset } = this.quality;
    this.skyAndSun.applyQuality();
    this.streetLights.setCount(preset.realLights);
    this.effects.setQuality(preset);
    this.sizeReflections();
    // New lights must join the reflection too.
    for (const light of this.streetLights.lights) light.layers.enable(REFLECT_LAYER);
  }

  sizeReflections() {
    const { x, y } = this.renderer.drawingSize;
    const { reflectionScale, reflectionDetail } = this.quality.preset;
    this.reflections.configure(reflectionScale, x, y, reflectionDetail);
  }

  handleShortcuts() {
    const { input } = this;
    if (input.wasPressed('toggleStats')) this.stats.toggle();
    if (input.wasPressed('toggleDebug')) this.debugPanel.toggle();
    if (input.wasPressed('timeOfDay')) this.hud.announce(`Time: ${this.skyAndSun.nextTimeOfDay()}`);
    if (input.wasPressed('weather')) this.hud.announce(`Weather: ${this.weather.next()}`);
    if (input.wasPressed('pause')) this.settingsPanel.toggle();
    if (input.wasPressed('freeCamera')) {
      this.freeCamera.toggle();
      this.hud.setVisible(!this.freeCamera.enabled);
      if (!this.freeCamera.enabled) this.cameraRig.snapTo(this.cameraTarget());
    }
    if (input.wasPressed('camera') && !this.freeCamera.enabled) {
      const mode = this.cameraRig.nextMode();
      this.hud.announce(`Camera: ${mode}`);
    }
    if (input.wasPressed('reset')) this.resetCar();
    if (input.wasPressed('lights')) this.hud.announce(this.lights.toggleHeadlights() ? 'Headlights on' : 'Headlights off');
    if (input.wasPressed('hazards')) this.hud.announce(this.lights.toggleHazards() ? 'Hazard lights on' : 'Hazard lights off');
    Object.keys(config.cars).forEach((id, i) => {
      if (input.wasPressed(`car${i + 1}`)) this.selectCar(id);
    });
  }

  updateWorld(dt) {
    const { camera } = this.cameraRig;
    if (this.freeCamera.enabled) {
      // Shadows follow a point on the ground a little way ahead of the camera.
      const reach = this.quality.preset.shadowHalfExtent * 0.6;
      camera.getWorldDirection(this.focus).setY(0).normalize().multiplyScalar(reach).add(camera.position).setY(0);
    } else {
      this.focus.copy(this.car.view.position);
    }
    const { environment } = this.skyAndSun;
    const { current } = this.weather;
    this.skyAndSun.update(dt, this.focus);
    this.world.update(dt, camera);
    this.world.followSun();
    this.environmentMap.update(dt, environment, current.overcast);
    this.streetLights.update(this.focus, camera, environment.night, current.fog, current.rain);
  }

  endFrame() {
    this.input.endFrame();
    this.debugPanel.update();
    this.stats.end();
  }

  dispose() {
    this.loop.stop();
    this.debugPanel?.dispose();
    this.stats?.dispose();
    this.effects?.dispose();
    this.car?.dispose();
    this.environmentMap?.dispose();
    this.streetLights?.dispose();
    this.reflections?.dispose();
    this.settingsPanel?.dispose();
    for (const unsubscribe of this.unsubscribers ?? []) unsubscribe();
    this.hud?.dispose();
    this.skyAndSun?.dispose();
    this.world?.dispose();
    this.physics?.dispose();
    this.freeCamera?.dispose();
    this.renderer?.dispose();
    this.input?.dispose();
    this.bus.clear();
  }
}

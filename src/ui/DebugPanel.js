import GUI from 'three/addons/libs/lil-gui.module.min.js';
import { Events } from '../core/events.js';
import { addTuningControls } from './tuningControls.js';

/** Changes under these keys of a car's data alter its looks, so its model is rebuilt. */
const MODEL_KEYS = ['color', 'dimensions', 'body'];

/** lil-gui panel that edits the live config. Changes last until the page is reloaded. */
export class DebugPanel {
  /** getCar() returns the car being driven; selectCar(id) swaps it. */
  constructor({ config, renderer, quality, skyAndSun, weather, bus, getCar, selectCar }) {
    this.config = config;
    this.getCar = getCar;
    this.gui = new GUI({ title: config.ui.debugPanel.title, width: config.ui.debugPanel.width });
    this.visible = false;
    this.gui.hide();
    this.carFolder = null;

    this.addGraphicsControls(quality, renderer);
    this.addTimeControls(skyAndSun, weather);
    this.addDrivingControls(selectCar);
    this.rebuildCar();
    this.addSection('Camera', config.camera, () => {});
    const effects = this.addSection('Effects', config.fx, () => {});
    effects.add({ repair: () => this.getCar().damage.repair() }, 'repair').name('repair car damage');
    effects.close();
    this.addSection('Sky and light (keyframes)', config.time, () => {});
    this.addSection('Weather', config.weather, () => {});
    this.addSection('Post-processing', config.graphics.post, () => {});
    this.addSection('Street lights', config.graphics.streetLights, () => {});
    // The preset can also be changed from the settings panel.
    this.unsubscribe = bus.on(Events.QUALITY_CHANGED, ({ name }) => {
      this.graphics.preset = name;
      this.presetController.updateDisplay();
    });
  }

  addSection(title, object, onChange) {
    const folder = this.gui.addFolder(title);
    addTuningControls(folder, object, onChange);
    folder.close();
    return folder;
  }

  addGraphicsControls(quality, renderer) {
    const folder = this.gui.addFolder('Graphics');
    const state = { preset: quality.name, drawCalls: 0, triangles: 0 };
    this.graphics = state;
    this.presetController = folder.add(state, 'preset', quality.names).onChange((name) => quality.setPreset(name));
    const info = [
      folder.add(state, 'drawCalls').name('draw calls').disable(),
      folder.add(state, 'triangles').disable(),
    ];
    this.refreshInfo = () => {
      state.drawCalls = renderer.webgl.info.render.calls;
      state.triangles = renderer.webgl.info.render.triangles;
      for (const controller of info) controller.updateDisplay();
    };
  }

  addTimeControls(skyAndSun, weather) {
    this.live = [
      this.gui.add(skyAndSun, 'hour', 0, 23.98, 0.02).name('time of day'),
      this.gui.add(weather, 'name', weather.names).name('weather'),
    ];
  }

  /** Settings shared by every car. */
  addDrivingControls(selectCar) {
    const { vehicle, cars } = this.config;
    this.choice = { car: this.getCar().id };
    const names = Object.fromEntries(Object.entries(cars).map(([id, car]) => [car.name, id]));
    this.choiceController = this.gui.add(this.choice, 'car', names).onChange((id) => selectCar(id));

    const assists = this.gui.addFolder('Driving assists');
    addTuningControls(assists, vehicle.assists, () => {});

    const { assists: _, spawn, startCar, ...handling } = vehicle;
    this.addSection('Handling (all cars)', handling, () => this.getCar().refresh());
  }

  /** Sliders for the car being driven. Rebuilt when the player changes car. */
  rebuildCar() {
    const car = this.getCar();
    this.carFolder?.destroy();
    this.choice.car = car.id;
    this.choiceController.updateDisplay();
    const { data } = car;
    this.carFolder = this.addSection(`Car: ${data.name}`, data, (path) => {
      this.getCar().refresh({ rebuildModel: MODEL_KEYS.includes(path[0]) });
    });
    // Printing the values makes it easy to copy a good setup back into the data file.
    this.carFolder.add({ print: () => console.log(JSON.stringify(data, null, 2)) }, 'print').name('print values to console');
  }

  toggle() {
    this.visible = !this.visible;
    this.gui.show(this.visible);
  }

  /** Called after each render, while the renderer still holds that frame's counts. */
  update() {
    if (!this.visible) return;
    this.refreshInfo();
    // Not while being edited, or the control would fight the player.
    for (const controller of this.live) {
      if (!controller.domElement.contains(document.activeElement)) controller.updateDisplay();
    }
  }

  dispose() {
    this.unsubscribe();
    this.gui.destroy();
  }
}

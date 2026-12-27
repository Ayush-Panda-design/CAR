import { cameraConfig } from './camera.config.js';
import { carsConfig } from './cars/index.js';
import { fxConfig } from './fx.config.js';
import { graphicsConfig } from './graphics.config.js';
import { inputConfig } from './input.config.js';
import { physicsConfig } from './physics.config.js';
import { timeConfig } from './time.config.js';
import { uiConfig } from './ui.config.js';
import { vehicleConfig } from './vehicle.config.js';
import { weatherConfig } from './weather.config.js';
import { worldConfig } from './world.config.js';

/** Every tunable value in the game. The debug panel edits these objects live. */
export const config = {
  camera: cameraConfig,
  cars: carsConfig,
  fx: fxConfig,
  graphics: graphicsConfig,
  input: inputConfig,
  physics: physicsConfig,
  time: timeConfig,
  ui: uiConfig,
  vehicle: vehicleConfig,
  weather: weatherConfig,
  world: worldConfig,
};

# City Drive

A stylised open-world driving game set in a Manhattan-inspired city, built with Three.js.

## Run

Requires Node.js 20.19 or later, or 22.12 or later.

    npm install
    npm run dev

`npm run build` creates a production build in `dist`, and `npm run preview` serves it.

## Controls

| Input | Action |
|---|---|
| W / Up, S / Down | Accelerate, brake and reverse |
| A / Left, D / Right | Steer |
| Space | Handbrake |
| Shift | Boost |
| L | Headlights (they also switch on by themselves at night) |
| Z | Hazard lights |
| R | Reset the car upright on the nearest road |
| 1, 2, 3 | Sports coupe, sedan, yellow taxi |
| C | Switch camera: chase, close chase, hood, cinematic orbit |
| V | Toggle the free camera |
| N | Jump to the next of dawn, noon, sunset and night |
| T | Next weather: clear, cloudy, rain, fog |
| Esc | Settings: time of day, clock speed, weather and graphics |
| F | Toggle the stats panel |
| G | Toggle the debug panel |
| Gamepad left stick and triggers | Steer, accelerate and brake |

In the free camera, drag to look, use WASD to move, E and Q to rise and sink, Shift to go
faster, and the mouse wheel to change speed.

To reverse, keep holding S once the car has stopped.

The indicators blink by themselves when you steer hard at low speed. To do a burnout, stop
and hold W and S together.

H (horn) is registered but does nothing yet.

## Time, weather and graphics

The clock runs by itself (one game minute per second at first). Street lamps, windows, neon
signs and billboards come on as the sun sets. Rain wets the road over a few seconds, adds
reflections and lowers tyre grip; the road dries slowly afterwards.

| Preset | Meant for | Adds |
|---|---|---|
| Low | Weak graphics | No bloom, smoothing or reflections; 2 lamp lights |
| Medium | A mid-range laptop | Bloom, FXAA, wet reflections of the city; 4 lamp lights |
| High | A dedicated graphics card | Ambient occlusion, SMAA, reflections of props and the car; 8 lamp lights |
| Ultra | A fast graphics card | Longer distances, more rain, sharper shadows and reflections; 12 lamp lights |

## Tuning

Press G for the debug panel. Every driving, car and camera value can be changed while you
drive. Changes are lost on reload, so copy the ones you like into the files below. The car
folder has a button that prints the current car to the browser console.

- `src/core/config/cars/` has one file per car.
- `src/core/config/vehicle.config.js` holds driving aids and settings shared by all cars.
- `src/core/config/camera.config.js` holds the cameras.
- `src/core/config/fx.config.js` holds the animations, lights and effects. The Effects folder
  of the debug panel also has a button that repairs the car.
- `src/core/config/time.config.js` holds the day/night cycle: clock speed, sunrise and sunset,
  and the colours and light at each hour.
- `src/core/config/weather.config.js` holds the weather states, rain, fog and wet-road grip.
- `src/core/config/graphics.config.js` holds the graphics presets, post-processing and street
  lights.

To use your own 3D model, set `model` in a car's file to the path of a `.glb` file. The
requirements for the file are described in `src/vehicle/CarModel.js`.

## Code

- `src/core/Game.js` creates every system and sets the order they run in.
- `src/core/config/` holds every tunable value.
- `src/core/events.js` lists the events modules use to communicate.
- `src/world/CityLayout.js` generates the city plan as plain data. Roads, buildings, props,
  colliders and the road graph are all built from it.
- `src/world/World.js` assembles the city and updates it each frame.
- `src/vehicle/CarPhysics.js` drives one car; `TireVehicle.js` is its tire model. Neither
  uses any graphics. `Car.js` and `CarModel.js` draw it.
- `src/world/SkyAndSun.js` runs the clock and lights the world; `Weather.js`, `EnvironmentMap.js`,
  `StreetLights.js`, `NeonSigns.js` and `WetReflections.js` do what their names say.
- `src/fx/PostProcessing.js` is the full-screen effect chain.
- `src/fx/` holds the effects. `Effects.js` owns the particle and weather effects. Particles, skid marks and sparks
  live in buffers made once at start, so driving creates no new objects for them.

Change `seed` in `src/core/config/world.config.js` to generate a different city. Change
`preset` in `src/core/config/graphics.config.js` to start with another graphics preset.

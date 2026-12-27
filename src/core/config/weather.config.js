/** Weather. Each state is a set of amounts from 0 to 1; changing state blends between them. */
export const weatherConfig = {
  start: 'clear',
  transition: 7, // s to change from one state to another
  wetTime: 9, // s of heavy rain until the road is fully wet
  dryTime: 50, // s for a wet road to dry
  states: {
    clear: { clouds: 0.4, overcast: 0, rain: 0, fog: 0 },
    cloudy: { clouds: 0.72, overcast: 0.62, rain: 0, fog: 0.03 },
    rain: { clouds: 0.85, overcast: 0.72, rain: 1, fog: 0.1 },
    fog: { clouds: 0.5, overcast: 0.55, rain: 0, fog: 1 },
  },
  wetGrip: 0.74, // share of dry tyre grip left on a fully wet road
  fog: { clearDensity: 0.00006, density: 0.011 }, // per metre
  light: {
    sunLoss: 0.84, // share of sunlight that full cloud takes away
    ambientGain: 0.05,
    greyColor: 0x8b95a1,
    fogGlowColor: 0x6d6470, // city light caught in fog at night
  },
  rain: {
    speed: 17, // m/s
    windX: 2.4,
    windZ: 1.1,
    length: 0.55, // m
    width: 0.012,
    opacity: 0.3,
    radius: 22, // m, half width of the box of rain round the camera
    height: 16,
    splashRadius: 24,
    splashOpacity: 0.45,
  },
  lensDrops: 1, // strength of the drops on the screen in hood view
};

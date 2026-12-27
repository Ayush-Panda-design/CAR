/**
 * The day/night cycle. Everything between two keyframes is blended.
 *
 * night drives windows, lamps and signs (0 to 1). gradient is how much of the sky is the
 * two painted colours rather than the physical sky shader.
 */
export const timeConfig = {
  startHour: 16.5,
  speed: 1, // game minutes per real second; 0 stops the clock
  sunrise: 6,
  sunset: 18.5,
  noonElevation: 58, // degrees
  moon: { azimuth: 205, elevation: 48 },
  /** Hours the time key steps through. */
  presets: { dawn: 6.5, noon: 12, sunset: 17.9, night: 22 },
  sky: {
    rayleigh: 1.6, mieCoefficient: 0.006, mieDirectionalG: 0.82, scale: 0.42,
    sunDiscSize: 0.9994, sunGlowPower: 350, sunGlowStrength: 0.45,
  },

  keyframes: [
    { hour: 0, night: 1, exposure: 1.1, sunColor: 0x8fa9e0, sunIntensity: 0.38, skyColor: 0x5a6aa6, groundColor: 0x6e5a56, ambient: 1.25,
      zenithColor: 0x060b1c, horizonColor: 0x2b2f4c, floorColor: 0x11131f, gradient: 1,
      bloom: 0.5, bloomThreshold: 1.2, saturation: 1.08, contrast: 1.04, tintColor: 0xf0f3ff },
    { hour: 5.2, night: 1, exposure: 1.1, sunColor: 0x8fa9e0, sunIntensity: 0.38, skyColor: 0x5a6aa6, groundColor: 0x6e5a56, ambient: 1.25,
      zenithColor: 0x081026, horizonColor: 0x343658, floorColor: 0x141622, gradient: 1,
      bloom: 0.5, bloomThreshold: 1.2, saturation: 1.08, contrast: 1.04, tintColor: 0xf0f3ff },
    { hour: 6.3, night: 0.55, exposure: 1.18, sunColor: 0xffa66b, sunIntensity: 2.2, skyColor: 0x9aa3cc, groundColor: 0x7d6a6c, ambient: 2.1,
      zenithColor: 0x31508c, horizonColor: 0xf2b493, floorColor: 0x5e5a68, gradient: 0.55,
      bloom: 0.42, bloomThreshold: 1.1, saturation: 1.08, contrast: 1.03, tintColor: 0xfff3ea },
    { hour: 7.8, night: 0, exposure: 1.1, sunColor: 0xffd7a8, sunIntensity: 3.9, skyColor: 0xbcd0e8, groundColor: 0xa39484, ambient: 2.4,
      zenithColor: 0x2d68b0, horizonColor: 0xd6dde4, floorColor: 0x8d979f, gradient: 0.4,
      bloom: 0.2, bloomThreshold: 1.7, saturation: 1.05, contrast: 1.03, tintColor: 0xffffff },
    { hour: 12, night: 0, exposure: 1.1, sunColor: 0xfff0da, sunIntensity: 4.8, skyColor: 0xc4d6ea, groundColor: 0xa89a88, ambient: 2.7,
      zenithColor: 0x2a68b8, horizonColor: 0xc3d6e6, floorColor: 0x8d979f, gradient: 0.4,
      bloom: 0.16, bloomThreshold: 2, saturation: 1.05, contrast: 1.03, tintColor: 0xffffff },
    { hour: 16, night: 0, exposure: 1.12, sunColor: 0xffe2b8, sunIntensity: 4.6, skyColor: 0xc4d2e8, groundColor: 0xa89684, ambient: 2.6,
      zenithColor: 0x2c66b0, horizonColor: 0xcbd5de, floorColor: 0x8d949c, gradient: 0.4,
      bloom: 0.2, bloomThreshold: 1.8, saturation: 1.07, contrast: 1.04, tintColor: 0xfffaf4 },
    { hour: 17.8, night: 0.35, exposure: 1.08, sunColor: 0xffa354, sunIntensity: 3.8, skyColor: 0xb0a8cc, groundColor: 0x97766c, ambient: 1.9,
      zenithColor: 0x35589c, horizonColor: 0xffb67d, floorColor: 0x6e6270, gradient: 0.55,
      bloom: 0.38, bloomThreshold: 1.25, saturation: 1.14, contrast: 1.06, tintColor: 0xfff1e4 },
    { hour: 18.6, night: 0.78, exposure: 1.02, sunColor: 0xff7a45, sunIntensity: 1.8, skyColor: 0xa3a0cc, groundColor: 0x8a6c70, ambient: 1.75,
      zenithColor: 0x2c3a78, horizonColor: 0xe98f80, floorColor: 0x52495c, gradient: 0.75,
      bloom: 0.48, bloomThreshold: 1.15, saturation: 1.14, contrast: 1.05, tintColor: 0xfff0ee },
    { hour: 19.8, night: 1, exposure: 1.1, sunColor: 0x8fa9e0, sunIntensity: 0.38, skyColor: 0x5a6aa6, groundColor: 0x6e5a56, ambient: 1.25,
      zenithColor: 0x060b1c, horizonColor: 0x2b2f4c, floorColor: 0x11131f, gradient: 1,
      bloom: 0.5, bloomThreshold: 1.2, saturation: 1.08, contrast: 1.04, tintColor: 0xf0f3ff },
    { hour: 24, night: 1, exposure: 1.1, sunColor: 0x8fa9e0, sunIntensity: 0.38, skyColor: 0x5a6aa6, groundColor: 0x6e5a56, ambient: 1.25,
      zenithColor: 0x060b1c, horizonColor: 0x2b2f4c, floorColor: 0x11131f, gradient: 1,
      bloom: 0.5, bloomThreshold: 1.2, saturation: 1.08, contrast: 1.04, tintColor: 0xf0f3ff },
  ],
};

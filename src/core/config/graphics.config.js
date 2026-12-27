export const graphicsConfig = {
  renderer: {
    antialias: false, // a post-processing pass does the smoothing
    powerPreference: 'high-performance',
  },

  /** Name of the preset used at start-up. */
  preset: 'medium',
  presets: {
    low: {
      maxPixelRatio: 0.8, shadowMapSize: 1024, shadowHalfExtent: 45, cityShadowMapSize: 2048,
      propDistanceScale: 0.6, detailDistance: 110, massingDistance: 380, fogScale: 0.7, anisotropy: 2,
      ao: false, bloom: false, bloomScale: 0.5, antialias: 'none', particleShare: 0.4, rainDrops: 3500, splashes: 300,
      reflectionScale: 0, reflectionDetail: false, realLights: 2,
    },
    medium: {
      maxPixelRatio: 1, shadowMapSize: 2048, shadowHalfExtent: 60, cityShadowMapSize: 4096,
      propDistanceScale: 1, detailDistance: 220, massingDistance: 700, fogScale: 1, anisotropy: 4,
      ao: false, bloom: true, bloomScale: 0.6, antialias: 'fxaa', particleShare: 0.75, rainDrops: 7000, splashes: 700,
      reflectionScale: 0.3, reflectionDetail: false, realLights: 4,
    },
    high: {
      maxPixelRatio: 1.5, shadowMapSize: 3072, shadowHalfExtent: 75, cityShadowMapSize: 4096,
      propDistanceScale: 1.4, detailDistance: 340, massingDistance: 1100, fogScale: 1.25, anisotropy: 8,
      ao: true, bloom: true, bloomScale: 1, antialias: 'smaa', particleShare: 1, rainDrops: 11000, splashes: 1100,
      reflectionScale: 0.5, reflectionDetail: true, realLights: 8,
    },
    ultra: {
      maxPixelRatio: 2, shadowMapSize: 4096, shadowHalfExtent: 90, cityShadowMapSize: 4096,
      propDistanceScale: 1.8, detailDistance: 480, massingDistance: 1500, fogScale: 1.4, anisotropy: 16,
      ao: true, bloom: true, bloomScale: 1, antialias: 'smaa', particleShare: 1, rainDrops: 16000, splashes: 1600,
      reflectionScale: 0.75, reflectionDetail: true, realLights: 12,
    },
  },

  /** Shadow map around the player. Shadows of buildings come from a separate city-wide map. */
  shadow: {
    distance: 200, // m from the focus point to the light
    near: 1,
    far: 420,
    bias: -0.0003,
    normalBias: 0.05,
    radius: 1.5,
  },

  /** Distance haze in clear weather, in metres. Fog weather pulls it in. */
  fog: { near: 140, far: 2000 },

  post: {
    ambientOcclusion: { radius: 1.1, strength: 0.85, maxDistance: 110 },
    bloom: { strength: 1, radius: 0.42 }, // strength scales the time of day's amount
    vignette: 0.24,
    grain: 0.025,
  },

  /** Nearby street lamps cast real light; halos glow round them at night. */
  streetLights: {
    color: 0xffc98a, intensity: 90, distance: 26, decay: 1.6,
    haloRange: 160, haloSize: 0.9, haloOpacity: 0.22,
  },
};

import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { clamp, lerp, smoothstep } from '../core/utils/math.js';

const DEGREES = Math.PI / 180;
const COLORS = ['sunColor', 'skyColor', 'groundColor', 'zenithColor', 'horizonColor', 'floorColor', 'tintColor'];
const NUMBERS = ['night', 'exposure', 'sunIntensity', 'ambient', 'gradient', 'bloom', 'bloomThreshold', 'saturation', 'contrast'];

/** Painted on top of the physical sky: blend to the painted colours, stars, cloud and fog. */
const skyFinish = /* glsl */ `
  vec3 painted = mix(uSkyHorizon, uSkyZenith, pow(max(direction.y, 0.0), 0.55));
  vec3 color = mix(min(texColor * uSkyScale, vec3(4.0)), painted, uGradient);

  float sunAmount = max(dot(direction, uRealSun), 0.0);
  float disc = smoothstep(uDiscSize, uDiscSize + 0.0002, sunAmount);
  float glow = pow(sunAmount, uGlowPower) * uGlowStrength + pow(sunAmount, 9.0) * 0.1;
  color += uSunColor * (disc * 5.0 + glow) * (1.0 - uOvercast) * step(-0.03, uRealSun.y);

  if (direction.y > 0.0) {
    vec3 starSpace = direction * 260.0;
    vec3 starCell = floor(starSpace);
    float star = step(0.9965, hash13(starCell)) * smoothstep(0.3, 0.05, length(starSpace - starCell - 0.5))
      * smoothstep(0.7, 1.0, uNight) * smoothstep(0.05, 0.4, direction.y);
    color += star * (0.25 + 0.75 * hash13(starCell + 7.0)) * (1.0 - uOvercast);

    // Two layers of drifting noise on a flat ceiling, fading out towards the horizon.
    vec2 ceiling = direction.xz / (direction.y + 0.12);
    float broad = texture2D(uNoise, ceiling * 0.055 + uTime * 0.0006).r;
    float fine = texture2D(uNoise, ceiling * 0.19 + uTime * 0.0011).g;
    float shift = (uClouds - 0.5) * 0.55;
    float density = smoothstep(0.52 - shift, 0.8 - shift, broad * 0.68 + fine * 0.34) * smoothstep(0.02, 0.3, direction.y);
    vec3 lit = mix(uSkyHorizon * 1.12, uSunColor * 0.32 + uSkyHorizon * 0.8, 0.35 + 0.65 * pow(sunAmount, 3.0));
    // Heavy cloud is darker underneath, with slow changes of tone.
    vec3 heavy = mix(uSkyHorizon, uSkyZenith, 0.6) * (0.65 + 0.75 * fine);
    color = mix(color, mix(lit, heavy, uOvercast), density * mix(0.8, 0.95, uOvercast));
  }

  color = mix(color, uSkyHorizon, smoothstep(0.1, -0.005, direction.y));
  color = mix(color, uSkyHorizon, uHaze);
  color = mix(color, uFloor, smoothstep(0.02, 0.35, -direction.y) * (1.0 - uHaze));
  gl_FragColor = vec4(color, 1.0);
`;

/**
 * The clock, the sky, the sun or moon, ambient light and fog, all shaped by the weather.
 * Publishes the light to the shared uniforms that the city materials read.
 */
export class SkyAndSun {
  constructor({ scene, webgl, settings, time, weather, weatherSettings, quality, uniforms }) {
    this.scene = scene;
    this.webgl = webgl;
    this.settings = settings;
    this.time = time;
    this.weather = weather;
    this.weatherSettings = weatherSettings;
    this.quality = quality;
    this.uniforms = uniforms;
    this.hour = time.startHour;

    this.sunDirection = uniforms.uSunDirection.value; // towards the light that casts shadows
    this.realSun = new THREE.Vector3();
    this.shadowFocus = new THREE.Vector3();
    this.lightRight = new THREE.Vector3();
    this.lightUp = new THREE.Vector3();
    this.lightMatrix = new THREE.Matrix4();
    this.colorA = new THREE.Color();
    this.grey = new THREE.Color();

    /** What the light is like now. Other systems read this every frame. */
    this.environment = { night: 0, elevation: 45, shadowStrength: 1, envWeights: new THREE.Vector3(1, 0, 0) };
    for (const key of COLORS) this.environment[key] = new THREE.Color();

    this.createSky();
    this.createLights();
    this.applyQuality();
    this.apply();
  }

  createSky() {
    this.sky = new Sky();
    this.sky.scale.setScalar(10000);
    this.sky.name = 'Sky';
    this.sky.frustumCulled = false;
    this.sky.renderOrder = 1000; // drawn last, so hidden sky pixels cost nothing
    const { material } = this.sky;
    const extra = {
      uSkyZenith: this.uniforms.uSkyZenith,
      uSkyHorizon: this.uniforms.uSkyHorizon,
      uSunColor: this.uniforms.uSunColor,
      uTime: this.uniforms.uTime,
      uNight: this.uniforms.uNight,
      uNoise: this.uniforms.uNoise,
      uRealSun: { value: this.realSun },
      uFloor: { value: new THREE.Color() },
      uGradient: { value: 0.5 },
      uSkyScale: { value: 0.4 },
      uClouds: { value: 0.4 },
      uOvercast: { value: 0 },
      uHaze: { value: 0 },
      uDiscSize: { value: 0.9994 },
      uGlowPower: { value: 350 },
      uGlowStrength: { value: 0.45 },
    };
    Object.assign(material.uniforms, extra);
    material.uniforms.showSunDisc.value = 0;
    material.uniforms.cloudCoverage.value = 0; // the cheaper clouds above are used instead
    const pars = Object.keys(extra).map((name) => {
      const { value } = extra[name];
      const type = value?.isTexture ? 'sampler2D' : value?.isVector3 || value?.isColor ? 'vec3' : 'float';
      return `uniform ${type} ${name};`;
    }).join('\n');
    material.fragmentShader = material.fragmentShader
      .replace('void main() {', `${pars}
        float hash13(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.zyx + 31.32);
          return fract((p.x + p.y) * p.z);
        }
        void main() {`)
      .replace('gl_FragColor = vec4( texColor, 1.0 );', skyFinish);
    this.scene.add(this.sky);
    this.scene.fog = new THREE.Fog(0xffffff, 1, 1000);
  }

  createLights() {
    const { shadow } = this.settings;
    this.hemisphere = new THREE.HemisphereLight();
    this.sun = new THREE.DirectionalLight();
    this.sun.castShadow = true;
    this.sun.shadow.camera.near = shadow.near;
    this.sun.shadow.camera.far = shadow.far;
    this.sun.shadow.bias = shadow.bias;
    this.sun.shadow.normalBias = shadow.normalBias;
    this.sun.shadow.radius = shadow.radius;
    this.scene.add(this.hemisphere, this.sun, this.sun.target);
  }

  applyQuality() {
    const { shadowMapSize, shadowHalfExtent } = this.quality.preset;
    const { shadow } = this.sun;
    if (shadow.mapSize.width !== shadowMapSize) {
      shadow.mapSize.set(shadowMapSize, shadowMapSize);
      // three.js creates a new map at the right size on the next render.
      shadow.map?.depthTexture?.dispose();
      shadow.map?.dispose();
      shadow.map = null;
    }
    shadow.camera.left = -shadowHalfExtent;
    shadow.camera.right = shadowHalfExtent;
    shadow.camera.top = shadowHalfExtent;
    shadow.camera.bottom = -shadowHalfExtent;
    shadow.camera.updateProjectionMatrix();
  }

  setHour(hour) {
    this.hour = ((hour % 24) + 24) % 24;
  }

  /** Steps to the next of the configured times and returns its name. */
  nextTimeOfDay() {
    const entries = Object.entries(this.time.presets);
    const next = entries.find(([, hour]) => hour > this.hour + 0.05) ?? entries[0];
    this.setHour(next[1]);
    return next[0];
  }

  /** The hour as text, such as 17:45. */
  get clock() {
    const minutes = Math.floor(this.hour * 60);
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  }

  /** Writes the blend of the two keyframes around the current hour into the environment. */
  sample() {
    const frames = this.time.keyframes;
    let i = 0;
    while (i < frames.length - 2 && frames[i + 1].hour <= this.hour) i += 1;
    const a = frames[i];
    const b = frames[i + 1];
    const t = clamp((this.hour - a.hour) / (b.hour - a.hour), 0, 1);
    const { environment } = this;
    for (const key of NUMBERS) environment[key] = lerp(a[key], b[key], t);
    for (const key of COLORS) environment[key].set(a[key]).lerp(this.colorA.set(b[key]), t);
  }

  /** Sun and moon move on smooth arcs. Sets both directions and returns the sun's height. */
  placeSun() {
    const { sunrise, sunset, noonElevation, moon } = this.time;
    const day = (this.hour - sunrise) / (sunset - sunrise); // 0 at sunrise, 1 at sunset
    const elevation = noonElevation * Math.sin(Math.PI * clamp(day, -0.35, 1.35));
    const azimuth = 90 + 180 * day; // east in the morning, south at noon, west in the evening
    setDirection(this.realSun, azimuth, elevation);
    // The moon takes over once the sun is down. Its light fades in from nothing, so the
    // swap of direction cannot be seen.
    if (elevation > -2) setDirection(this.sunDirection, azimuth, Math.max(elevation, 4));
    else setDirection(this.sunDirection, moon.azimuth, moon.elevation);
    return elevation;
  }

  /** Puts the time of day and the weather into the lights, the sky and the shared uniforms. */
  apply() {
    this.sample();
    const { environment, uniforms, weather, weatherSettings } = this;
    const { overcast, rain, fog, clouds } = weather.current;
    const { light } = weatherSettings;
    const elevation = this.placeSun();
    environment.elevation = elevation;
    // Dull weather brings the street lights on a little early.
    const night = Math.max(environment.night, overcast * 0.3 + rain * 0.18 + fog * 0.2);
    environment.night = night;

    // Axes of the shadow map in world space, used to snap it to whole texels.
    this.lightMatrix.lookAt(this.sunDirection, origin, THREE.Object3D.DEFAULT_UP);
    this.lightRight.setFromMatrixColumn(this.lightMatrix, 0);
    this.lightUp.setFromMatrixColumn(this.lightMatrix, 1);

    const height = elevation > -2 ? smoothstep(-2, 7, elevation) : smoothstep(-2, -8, elevation);
    this.sun.color.copy(environment.sunColor);
    this.sun.intensity = environment.sunIntensity * height * (1 - light.sunLoss * overcast);
    environment.shadowStrength = height * (1 - overcast * 0.92);

    // Cloud turns the sky and the ambient light grey, as bright as the clear sky was.
    this.grey.set(light.greyColor);
    const matched = this.colorA.copy(this.grey).multiplyScalar(luminance(environment.horizonColor) / luminance(this.grey));
    environment.horizonColor.lerp(matched, overcast * 0.85);
    environment.zenithColor.lerp(matched.multiplyScalar(0.55), overcast * 0.85);
    environment.horizonColor.lerp(this.grey.set(light.fogGlowColor), fog * night * 0.85);
    this.grey.set(light.greyColor);
    environment.skyColor.lerp(this.colorA.copy(this.grey).multiplyScalar(luminance(environment.skyColor) / luminance(this.grey)), overcast * 0.7);

    this.hemisphere.color.copy(environment.skyColor);
    this.hemisphere.groundColor.copy(environment.groundColor);
    this.hemisphere.intensity = environment.ambient * (1 + light.ambientGain * overcast);

    const { near, far } = this.settings.fog;
    this.scene.fog.near = lerp(near, 20, fog);
    this.scene.fog.far = lerp(far, 620, fog) * this.quality.preset.fogScale;
    uniforms.uFogNear.value = this.scene.fog.near;
    uniforms.uFogFar.value = this.scene.fog.far;
    const { clearDensity, density } = weatherSettings.fog;
    uniforms.uFogDensity.value = clearDensity + density * fog * fog;
    uniforms.uNight.value = night;
    uniforms.uRain.value = rain;
    uniforms.uWetness.value = weather.wetness;
    uniforms.uShadowStrength.value = environment.shadowStrength;
    uniforms.uSkyZenith.value.copy(environment.zenithColor);
    uniforms.uSkyHorizon.value.copy(environment.horizonColor);
    uniforms.uSunColor.value.copy(environment.sunColor).multiplyScalar(Math.min(1, this.sun.intensity / 3));

    const sky = this.sky.material.uniforms;
    const { rayleigh, mieCoefficient, mieDirectionalG, scale, sunDiscSize, sunGlowPower, sunGlowStrength } = this.time.sky;
    sky.rayleigh.value = rayleigh;
    sky.mieCoefficient.value = mieCoefficient;
    sky.mieDirectionalG.value = mieDirectionalG;
    sky.sunPosition.value.copy(this.realSun);
    sky.uFloor.value.copy(environment.floorColor);
    sky.uGradient.value = Math.max(environment.gradient, overcast);
    sky.uSkyScale.value = scale;
    sky.uClouds.value = clouds;
    sky.uOvercast.value = overcast;
    sky.uHaze.value = fog * 0.92;
    sky.uDiscSize.value = sunDiscSize;
    sky.uGlowPower.value = sunGlowPower;
    sky.uGlowStrength.value = sunGlowStrength;

    this.webgl.toneMappingExposure = environment.exposure;

    // Which of the three sky photographs the reflections show.
    const dark = smoothstep(0.55, 1, night);
    const low = 1 - smoothstep(6, 28, elevation);
    environment.envWeights.set((1 - dark) * (1 - low), (1 - dark) * low, dark);
  }

  /** Runs the clock, then centres the sun's shadow area on a point near the player. */
  update(dt, focus) {
    this.setHour(this.hour + (dt * this.time.speed) / 60);
    this.apply();

    const { distance } = this.settings.shadow;
    const { shadowMapSize, shadowHalfExtent } = this.quality.preset;
    const texelSize = (shadowHalfExtent * 2) / shadowMapSize;

    // Moving the shadow map by fractions of a texel makes shadow edges shimmer, so round
    // its position to whole texels.
    this.shadowFocus.copy(focus);
    const right = this.shadowFocus.dot(this.lightRight);
    const up = this.shadowFocus.dot(this.lightUp);
    this.shadowFocus
      .addScaledVector(this.lightRight, Math.round(right / texelSize) * texelSize - right)
      .addScaledVector(this.lightUp, Math.round(up / texelSize) * texelSize - up);

    this.sun.target.position.copy(this.shadowFocus);
    this.sun.position.copy(this.shadowFocus).addScaledVector(this.sunDirection, distance);
  }

  dispose() {
    this.scene.remove(this.sky, this.hemisphere, this.sun, this.sun.target);
    this.scene.fog = null;
    this.sky.dispose();
    this.sun.dispose();
    this.hemisphere.dispose();
  }
}

const origin = new THREE.Vector3();

/** Compass azimuth (0 north, 90 east) and height, both in degrees. */
function setDirection(vector, azimuth, elevation) {
  const a = azimuth * DEGREES;
  const e = elevation * DEGREES;
  vector.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

function luminance(color) {
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
}

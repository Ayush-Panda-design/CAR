import * as THREE from 'three';
import { createFacadeTexture } from './facadeTextures.js';
import { createManholeTexture } from './Manholes.js';
import {
  createAsphaltTextures, createGrassTexture, createNoiseTexture, createSidewalkTexture,
  createWaterNormalTexture,
} from './proceduralTextures.js';

/**
 * Fades to exactly the colour the sky shader draws at the horizon. The built-in fog skips
 * tone mapping, which would leave a visible line where the city meets the sky.
 */
export const horizonFog = /* glsl */ `
  uniform float uFogDensity;

  // Distance haze, plus exponential fog that the weather thickens.
  float fogAmount(float depth, float near, float far) {
    return 1.0 - (1.0 - smoothstep(near, far, depth)) * exp(-depth * uFogDensity);
  }

  vec3 applyHorizonFog(vec3 color, vec3 horizon, float amount) {
    #ifdef TONE_MAPPING
      horizon = toneMapping(horizon);
    #endif
    return mix(color, linearToOutputTexel(vec4(horizon, 1.0)).rgb, amount);
  }
`;

/** Shader code shared by every material in the city. */
const sharedVertex = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNrm;
`;

const sharedVertexMain = /* glsl */ `
  vec4 cityPosition = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    cityPosition = instanceMatrix * cityPosition;
  #endif
  vWorldPos = (modelMatrix * cityPosition).xyz;
  vWorldNrm = normalize((vec4(transformedNormal, 0.0) * viewMatrix).xyz);
`;

const sharedFragment = /* glsl */ `
  uniform float uTime;
  uniform float uNight;
  uniform vec3 uSunDirection;
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyHorizon;
  uniform sampler2DShadow uCityShadowMap;
  uniform mat4 uCityShadowMatrix;
  uniform float uCityShadowTexel;
  uniform vec4 uPlaza; // x, z, radius, brightness
  uniform vec3 uPlazaColor;
  uniform vec3 uSunColor;
  uniform sampler2D uNoise;
  uniform float uShadowStrength;
  uniform float uWetness;
  uniform float uRain;
  uniform sampler2D uReflectMap;
  uniform mat4 uReflectMatrix;
  uniform float uReflectStrength;
  varying vec3 vWorldPos;
  varying vec3 vWorldNrm;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  // Shadows of buildings, from the map CityShadow.js renders when the sun moves.
  float getCityShadow() {
    vec3 offsetPosition = vWorldPos + normalize(vWorldNrm) * 0.9 + uSunDirection * 1.2;
    vec3 p = (uCityShadowMatrix * vec4(offsetPosition, 1.0)).xyz;
    if (any(lessThan(p, vec3(0.0))) || any(greaterThan(p, vec3(1.0)))) return 1.0;
    float t = uCityShadowTexel * 0.75;
    float lit = 0.25 * (
      texture(uCityShadowMap, vec3(p.xy + vec2(-t, -t), p.z)) +
      texture(uCityShadowMap, vec3(p.xy + vec2(t, -t), p.z)) +
      texture(uCityShadowMap, vec3(p.xy + vec2(-t, t), p.z)) +
      texture(uCityShadowMap, vec3(p.xy + vec2(t, t), p.z))
    );
    return mix(1.0, lit, uShadowStrength);
  }

  /** Where water stands on a wet road, from 0 to 1. */
  float puddleMask() {
    float n = texture2D(uNoise, vWorldPos.xz * 0.023).r * 0.68 + texture2D(uNoise, vWorldPos.zx * 0.11).g * 0.32;
    return smoothstep(0.5, 0.6, n);
  }

  /** What a wet, level surface mirrors. Uses the reflection picture, or the sky without one. */
  vec3 wetReflection(float puddle) {
    if (uWetness < 0.001) return vec3(0.0);
    vec3 view = normalize(vWorldPos - cameraPosition);
    float fresnel = 0.035 + 0.965 * pow(1.0 - clamp(-view.y, 0.0, 1.0), 4.0);
    // Rain stirs the surface; the rough road breaks the picture into streaks.
    vec2 ripple = (texture2D(uNoise, vWorldPos.xz * 0.83 + uTime * 0.31).gb - 0.5)
      * (texture2D(uNoise, vWorldPos.zx * 0.61 - uTime * 0.27).r) * 0.03 * uRain
      + (texture2D(uNoise, vWorldPos.zx * 0.47).rg - 0.5) * 0.026 * (1.0 - puddle);
    vec4 p = uReflectMatrix * vec4(vWorldPos, 1.0);
    vec2 uv = p.xy / max(p.w, 0.001) + ripple;
    float blur = mix(2.6, 0.3, puddle);
    float smear = 0.016 * (1.0 - puddle * 0.75);
    vec3 mirrored = textureLod(uReflectMap, uv, blur).rgb * 0.5
      + textureLod(uReflectMap, uv + vec2(0.0, smear), blur + 0.7).rgb * 0.3
      + textureLod(uReflectMap, uv - vec2(0.0, smear * 1.8), blur + 1.0).rgb * 0.2;
    mirrored = mix(uSkyHorizon * 0.7, mirrored, uReflectStrength);
    return mirrored * fresnel * uWetness * mix(0.5, 1.0, puddle);
  }

  // Coloured light the billboards spill onto the plaza and the buildings around it.
  vec3 getPlazaLight() {
    vec2 d = (vWorldPos.xz - uPlaza.xy) / uPlaza.z;
    float falloff = exp(-dot(d, d) * 1.4) * exp(-max(vWorldPos.y - 25.0, 0.0) * 0.03);
    vec3 drift = 0.75 + 0.25 * sin(vec3(0.0, 2.1, 4.2) + uTime * 0.6 + vWorldPos.x * 0.05 + vWorldPos.z * 0.04);
    return uPlazaColor * drift * falloff * uPlaza.w * uNight;
  }
`;

const facadeFragment = /* glsl */ `
  vec3 facadeHash(vec2 cell) {
    return vec3(hash12(cell), hash12(cell + 71.7), hash12(cell + 153.3));
  }

  // Cheap stand-in for a reflection: the sky above a ragged dark skyline.
  vec3 reflectCity(vec3 direction) {
    float skyline = 0.06 + 0.2 * hash12(floor(vec2(atan(direction.z, direction.x) * 9.0, 3.0)));
    vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(max(direction.y, 0.0), 0.55));
    return mix(uSkyHorizon * 0.24, sky, smoothstep(skyline - 0.03, skyline + 0.05, direction.y));
  }
`;

/** Paving that darkens and mirrors when wet. */
function wetPaving(name, shine, darkening) {
  return {
    name,
    color: `diffuseColor.rgb *= 1.0 - uWetness * ${(darkening * 0.7).toFixed(2)};`,
    emissive: `totalEmissiveRadiance += wetReflection(puddleMask() * 0.6) * step(0.7, vWorldNrm.y) * ${shine.toFixed(2)};`,
  };
}

/** Creates every material used by the city, and the uniforms they share. */
export class CityMaterials {
  constructor(anisotropy) {
    this.uniforms = {
      uTime: { value: 0 },
      uNight: { value: 0 },
      uSunDirection: { value: new THREE.Vector3(0, 1, 0) },
      uSkyZenith: { value: new THREE.Color() },
      uSkyHorizon: { value: new THREE.Color() },
      uSunColor: { value: new THREE.Color() },
      uFogNear: { value: 1 },
      uFogFar: { value: 1000 },
      uCityShadowMap: { value: null },
      uCityShadowMatrix: { value: new THREE.Matrix4() },
      uCityShadowTexel: { value: 1 / 4096 },
      uPlaza: { value: new THREE.Vector4(0, 0, 1, 1) },
      uPlazaColor: { value: new THREE.Color() },
      uNoise: { value: createNoiseTexture() },
      uFogDensity: { value: 0 },
      uShadowStrength: { value: 1 },
      uWetness: { value: 0 },
      uRain: { value: 0 },
      uReflectMap: { value: null },
      uReflectMatrix: { value: new THREE.Matrix4() },
      uReflectStrength: { value: 0 },
      uWaterNormals: { value: createWaterNormalTexture() },
    };

    const asphalt = createAsphaltTextures(anisotropy);
    this.textures = {
      facade: createFacadeTexture(anisotropy),
      asphalt: asphalt.map,
      asphaltNormal: asphalt.normalMap,
      sidewalk: createSidewalkTexture(anisotropy),
      grass: createGrassTexture(anisotropy),
      manhole: createManholeTexture(anisotropy),
    };

    this.facade = this.createFacade();
    this.asphalt = this.createAsphalt();
    this.markings = this.createMarkings();
    this.sidewalk = this.patch(
      new THREE.MeshLambertMaterial({ map: this.textures.sidewalk, vertexColors: true }),
      wetPaving('sidewalk', 0.3, 0.45),
    );
    this.grass = this.patch(
      new THREE.MeshLambertMaterial({ map: this.textures.grass, vertexColors: true }),
    );
    this.manhole = this.patch(new THREE.MeshLambertMaterial({
      map: this.textures.manhole, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10,
    }), wetPaving('manhole', 0.4, 0.8));
    this.props = this.createProps();
    this.foliage = this.createFoliage();
    this.lampPool = this.createLampPool();
    this.water = this.createWater();
  }

  /**
   * Adds the shared code to a built-in material: city shadows, plaza light and world
   * position. Extra snippets go into fixed places in the shader.
   */
  patch(material, extra = {}) {
    const {
      name = 'plain', uniforms = {}, vertexPars = '', vertexBegin = '', vertexMain = '',
      fragmentPars = '', color = '', emissive = '', roughness = '', normal = '',
    } = extra;

    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${sharedVertex}\n${vertexPars}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertexBegin}`)
        .replace('#include <project_vertex>', `#include <project_vertex>\n${sharedVertexMain}\n${vertexMain}`);

      const lights = THREE.ShaderChunk.lights_fragment_begin.replace(
        'getDirectionalLightInfo( directionalLight, directLight );',
        'getDirectionalLightInfo( directionalLight, directLight );\n directLight.color *= getCityShadow();',
      );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${sharedFragment}\n${horizonFog}\n${fragmentPars}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * getPlazaLight();\n${emissive}`,
        )
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${roughness}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`)
        .replace('#include <lights_fragment_begin>', lights)
        .replace('#include <fog_fragment>', 'gl_FragColor.rgb = applyHorizonFog(gl_FragColor.rgb, uSkyHorizon, fogAmount(vFogDepth, fogNear, fogFar));');
    };
    material.customProgramCacheKey = () => `city-${name}`;
    return material;
  }

  /** Gives a model from outside the city the same shadows, fog and plaza light. */
  applyTo(object) {
    object.traverse((child) => {
      if (child.isMesh) this.patch(child.material);
    });
  }

  createFacade() {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    return this.patch(material, {
      name: 'facade',
      uniforms: { uFacade: { value: this.textures.facade } },
      vertexPars: /* glsl */ `
        attribute vec2 aFacadeUv;
        attribute vec4 aFacade; // layer, seed, share of lit windows, reflectivity
        varying vec2 vFacadeUv;
        varying vec4 vFacade;
      `,
      vertexMain: 'vFacadeUv = aFacadeUv; vFacade = aFacade;',
      fragmentPars: /* glsl */ `
        uniform mediump sampler2DArray uFacade;
        varying vec2 vFacadeUv;
        varying vec4 vFacade;
        float glassAmount;
        ${facadeFragment}
      `,
      color: /* glsl */ `
        vec4 facadeTexel = texture(uFacade, vec3(vFacadeUv * 0.25, floor(vFacade.x + 0.5)));
        glassAmount = facadeTexel.a;
        float facadeSeed = floor(vFacade.y + 0.5);
        vec2 windowCell = floor(vFacadeUv) + vec2(facadeSeed * 7.0, facadeSeed * 3.0);
        vec2 cellSize = fwidth(vFacadeUv);
        // Fades out per-window detail once windows are smaller than a pixel.
        float windowDetail = 1.0 - smoothstep(0.3, 0.9, max(cellSize.x, cellSize.y));
        vec3 windowRandom = facadeHash(windowCell);

        // Streets are darker near the ground, where less sky is visible.
        float groundShade = mix(0.62, 1.0, smoothstep(0.0, 22.0, vWorldPos.y));
        float grime = 0.86 + 0.28 * texture2D(uNoise, vec2(vWorldPos.x + vWorldPos.z, vWorldPos.y) * 0.013).r;
        vec3 wallColor = facadeTexel.rgb * vColor.rgb * grime * groundShade;

        // Some windows have a blind pulled part of the way down.
        float blind = step(windowRandom.y, 0.22) * step(1.0 - windowRandom.z * 0.75, fract(vFacadeUv.y));
        vec3 glassColor = mix(vec3(0.018, 0.022, 0.028), vec3(0.2, 0.185, 0.16) * groundShade, blind * windowDetail);
        diffuseColor.rgb = mix(wallColor, glassColor, glassAmount);
      `,
      emissive: /* glsl */ `
        {
          vec3 facing = normalize(vWorldNrm);
          vec3 viewRay = normalize(vWorldPos - cameraPosition);
          // Panes never sit perfectly flat, so each one reflects a slightly different spot.
          vec3 tilted = normalize(facing + (windowRandom - 0.5) * 0.035 * windowDetail);
          vec3 mirrored = reflect(viewRay, tilted);
          float fresnel = pow(1.0 - clamp(-dot(viewRay, facing), 0.0, 1.0), 3.0);
          float reflectance = mix(vFacade.w, 0.95, fresnel);
          vec3 glassTint = mix(vec3(1.0), vColor.rgb * 1.5, step(0.3, vFacade.w));
          vec3 reflection = reflectCity(mirrored) * glassTint;
          float glint = pow(max(dot(mirrored, uSunDirection), 0.0), 260.0);
          reflection += uSunColor * glint * 5.0 * getCityShadow();
          totalEmissiveRadiance += reflection * reflectance * glassAmount * (1.0 - blind * windowDetail * 0.6);

          // Lit rooms. Offices also switch on whole floors at a time.
          float floorRandom = hash12(vec2(windowCell.y, facadeSeed + 5.0));
          // Fewer rooms are lit while there is still daylight.
          float litTotal = vFacade.z * mix(0.35, 0.85, uNight * uNight);
          float litShare = litTotal * mix(1.0, 0.3 + floorRandom * 1.4, step(0.3, vFacade.w));
          float isLit = step(windowRandom.x, litShare);
          vec3 warm = mix(vec3(1.0, 0.56, 0.22), vec3(1.0, 0.76, 0.45), windowRandom.z);
          vec3 cool = mix(vec3(0.5, 0.7, 1.0), vec3(1.0, 0.9, 0.68), windowRandom.z);
          vec3 roomColor = mix(warm, cool, step(mix(0.86, 0.6, step(0.3, vFacade.w)), windowRandom.y));
          float roomShade = (0.2 + 0.8 * windowRandom.z * windowRandom.z) * mix(1.0, 0.55 + 0.6 * fract(vFacadeUv.y), windowDetail);
          vec3 nearGlow = roomColor * roomShade * isLit;
          vec3 farGlow = vec3(1.0, 0.77, 0.5) * 0.46 * litTotal;
          totalEmissiveRadiance += mix(farGlow, nearGlow, windowDetail) * glassAmount * uNight * 1.15;
        }
      `,
    });
  }

  createAsphalt() {
    const material = new THREE.MeshStandardMaterial({
      map: this.textures.asphalt,
      normalMap: this.textures.asphaltNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.82,
    });
    return this.patch(material, {
      name: 'asphalt',
      fragmentPars: 'float wetPuddle;',
      // A wet road is darker and much smoother, and flat where water stands.
      roughness: 'roughnessFactor = mix(roughnessFactor, mix(0.34, 0.07, wetPuddle), uWetness);',
      normal: 'normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), wetPuddle * uWetness));',
      emissive: 'totalEmissiveRadiance += wetReflection(wetPuddle) * step(0.7, vWorldNrm.y);',
      color: /* glsl */ `
        wetPuddle = puddleMask();
        diffuseColor.rgb *= 1.0 - uWetness * (0.38 + 0.22 * wetPuddle);
        // Broad tone changes hide the texture's repetition.
        vec3 wear = texture2D(uNoise, vWorldPos.xz * 0.0071).rgb;
        float repair = smoothstep(0.56, 0.58, texture2D(uNoise, vWorldPos.zx * 0.0193).g);
        diffuseColor.rgb *= (0.72 + 0.62 * wear.r) * mix(1.0, 0.78, repair);
      `,
    });
  }

  /** Lane lines and crosswalks, drawn on a transparent layer over the asphalt. */
  createMarkings() {
    const material = new THREE.MeshLambertMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -8,
    });
    return this.patch(material, {
      name: 'markings',
      vertexPars: /* glsl */ `
        attribute vec4 aRoad;   // metres right of the centre line, metres along, length, half width
        attribute vec3 aLanes;  // lanes per direction, lane width, seed
        varying vec4 vRoad;
        varying vec3 vLanes;
      `,
      vertexMain: 'vRoad = aRoad; vLanes = aLanes;',
      emissive: 'totalEmissiveRadiance += wetReflection(puddleMask()) * 0.8;',
      fragmentPars: /* glsl */ `
        varying vec4 vRoad;
        varying vec3 vLanes;

        // Coverage of a stripe, softened over one pixel and dimmed when thinner than that.
        float stripe(float distanceToCenter, float halfWidth, float pixel) {
          float coverage = clamp((halfWidth - abs(distanceToCenter)) / pixel + 0.5, 0.0, 1.0);
          return coverage * min(1.0, 2.0 * halfWidth / pixel);
        }
      `,
      color: /* glsl */ `
        float across = vRoad.x;
        float along = vRoad.y;
        float fromEnd = min(along, vRoad.z - along);
        float pixelX = max(fwidth(across), 0.001);
        float pixelY = max(fwidth(along), 0.001);
        float lanes = floor(vLanes.x + 0.5);
        float laneWidth = vLanes.y;

        // Crosswalk bars; they average out to a flat tone in the distance.
        float barPhase = abs(fract(across / 1.25) - 0.5) * 1.25;
        float bars = mix(clamp((0.31 - barPhase) / pixelX + 0.5, 0.0, 1.0), 0.5, smoothstep(0.4, 1.2, pixelX));
        float white = bars * stripe(fromEnd - 2.5, 1.7, pixelY) * step(abs(across), vRoad.w - 0.35);

        // Stop lines sit only on the side where traffic arrives.
        float arriving = step(0.0, along * 2.0 > vRoad.z ? across : -across);
        white = max(white, stripe(fromEnd - 5.4, 0.25, pixelY) * arriving * step(abs(across), lanes * laneWidth));

        float body = clamp((fromEnd - 6.2) / pixelY, 0.0, 1.0);
        float dash = clamp((1.5 - abs(mod(along, 9.0) - 4.5)) / pixelY + 0.5, 0.0, 1.0);
        if (lanes > 1.5) white = max(white, stripe(abs(across) - laneWidth, 0.075, pixelX) * dash * body);
        white = max(white, stripe(abs(across) - lanes * laneWidth, 0.05, pixelX) * body * 0.6);
        float yellow = stripe(abs(across) - 0.17, 0.065, pixelX) * body;

        float wearNoise = texture2D(uNoise, vWorldPos.xz * 0.21).g;
        float paintWear = 0.62 + 0.5 * wearNoise;
        diffuseColor = vec4(mix(vec3(0.72), vec3(0.85, 0.52, 0.04), step(white, yellow)), max(white, yellow) * min(paintWear, 1.0));
        diffuseColor.rgb *= 1.0 - uWetness * 0.45;
      `,
    });
  }

  createProps() {
    return this.patch(new THREE.MeshLambertMaterial({ vertexColors: true }), {
      name: 'props',
      vertexPars: 'attribute vec2 aGlow; varying vec2 vGlow; // strength by night, strength by day',
      vertexMain: 'vGlow = aGlow;',
      fragmentPars: 'varying vec2 vGlow;',
      emissive: 'totalEmissiveRadiance += vColor.rgb * mix(vGlow.y, vGlow.x, uNight);',
    });
  }

  createFoliage() {
    return this.patch(new THREE.MeshLambertMaterial({ vertexColors: true }), {
      name: 'foliage',
      vertexPars: 'uniform float uTime;',
      vertexBegin: /* glsl */ `
        #ifdef USE_INSTANCING
          float swayPhase = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.23;
          float swayAmount = smoothstep(1.5, 7.0, position.y) * 0.09;
          transformed.x += sin(uTime * 1.1 + swayPhase + position.y * 0.5) * swayAmount;
          transformed.z += cos(uTime * 0.9 + swayPhase + position.x * 0.6) * swayAmount;
        #endif
      `,
      color: /* glsl */ `
        // Dappled noise breaks the smooth surface up into leaves.
        vec3 facing = abs(normalize(vWorldNrm));
        float leaves = texture2D(uNoise, vWorldPos.xz * 0.21).b * facing.y
          + texture2D(uNoise, vWorldPos.zy * 0.21).b * facing.x
          + texture2D(uNoise, vWorldPos.xy * 0.21).b * facing.z;
        leaves /= facing.x + facing.y + facing.z;
        diffuseColor.rgb *= 0.12 + 1.8 * leaves;
      `,
    });
  }

  /** Warm circles of light on the ground below street lamps, instead of real lights. */
  createLampPool() {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -12,
      uniforms: {
        uNight: this.uniforms.uNight, uFogFar: this.uniforms.uFogFar, uFogDensity: this.uniforms.uFogDensity,
      },
      vertexShader: /* glsl */ `
        varying vec2 vOffset;
        varying float vDistance;
        void main() {
          vOffset = position.xz;
          vec4 viewPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          vDistance = -viewPosition.z;
          gl_Position = projectionMatrix * viewPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uNight;
        uniform float uFogFar;
        uniform float uFogDensity;
        varying vec2 vOffset;
        varying float vDistance;
        void main() {
          float falloff = max(1.0 - length(vOffset), 0.0);
          float strength = falloff * falloff * 0.34 * 0.45 * uNight * uNight * (1.0 - smoothstep(0.0, uFogFar * 0.8, vDistance)) * exp(-vDistance * uFogDensity);
          gl_FragColor = vec4(vec3(1.0, 0.62, 0.28) * strength, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
  }

  createWater() {
    const { uniforms } = this;
    return new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying float vDepth;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorldPos = world.xyz;
          vec4 view = viewMatrix * world;
          vDepth = -view.z;
          gl_Position = projectionMatrix * view;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uNight;
        uniform vec3 uSunDirection;
        uniform vec3 uSunColor;
        uniform vec3 uSkyZenith;
        uniform vec3 uSkyHorizon;
        uniform float uFogNear;
        uniform float uFogFar;
        uniform sampler2D uWaterNormals;
        varying vec3 vWorldPos;
        varying float vDepth;
        ${horizonFog}

        void main() {
          vec2 p = vWorldPos.xz;
          vec2 slope = texture2D(uWaterNormals, p * 0.021 + uTime * vec2(0.008, 0.013)).xy
            + texture2D(uWaterNormals, p.yx * 0.057 - uTime * vec2(0.017, 0.009)).xy - 1.0;
          float calm = 1.0 / (1.0 + vDepth * 0.004);
          vec3 normal = normalize(vec3(slope.x * 0.42 * calm, 1.0, slope.y * 0.42 * calm));
          vec3 ray = normalize(vWorldPos - cameraPosition);
          vec3 mirrored = reflect(ray, normal);
          mirrored.y = abs(mirrored.y);
          vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(mirrored.y, 0.55));
          float fresnel = 0.06 + 0.94 * pow(1.0 - max(-dot(ray, normal), 0.0), 4.0);
          vec3 deep = mix(vec3(0.018, 0.062, 0.075), vec3(0.004, 0.009, 0.02), uNight);
          vec3 color = mix(deep, sky * 0.85, fresnel);
          color += uSunColor * pow(max(dot(mirrored, uSunDirection), 0.0), 180.0) * 2.5;
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.rgb = applyHorizonFog(gl_FragColor.rgb, uSkyHorizon, fogAmount(vDepth, uFogNear, uFogFar));
        }
      `,
    });
  }

  dispose() {
    for (const texture of Object.values(this.textures)) texture.dispose();
    this.uniforms.uNoise.value.dispose();
    this.uniforms.uWaterNormals.value.dispose();
    for (const material of [
      this.facade, this.asphalt, this.markings, this.manhole, this.sidewalk, this.grass, this.props,
      this.foliage, this.lampPool, this.water,
    ]) material.dispose();
  }
}

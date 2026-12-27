import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { AmbientOcclusionPass } from './AmbientOcclusionPass.js';

/** Last pass, on the finished picture: colour grade, lens drops, vignette and film grain. */
const gradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uSaturation: { value: 1 },
    uContrast: { value: 1 },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uVignette: { value: 0.2 },
    uGrain: { value: 0.02 },
    uDrops: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uAspect;
    uniform float uSaturation;
    uniform float uContrast;
    uniform vec3 uTint;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uDrops;
    varying vec2 vUv;

    vec3 hash32(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
      q += dot(q, q.yxz + 33.33);
      return fract((q.xxy + q.yzz) * q.zyx);
    }

    /** Drops on the screen: each cell holds at most one, which appears, sits and dries. */
    vec3 drops(vec2 uv, float cells) {
      vec2 grid = vec2(uv.x * uAspect, uv.y) * cells;
      vec2 id = floor(grid);
      vec3 random = hash32(id);
      float life = fract(uTime * (0.09 + random.z * 0.12) + random.x);
      float present = step(0.6, hash32(id + floor(uTime * (0.09 + random.z * 0.12) + random.x)).y);
      vec2 offset = grid - id - 0.5 - (random.xy - 0.5) * 0.4;
      offset.y *= 0.85;
      float radius = (0.14 + 0.18 * random.z) * min(1.0, life * 14.0);
      float inside = smoothstep(radius, radius * 0.6, length(offset)) * present * (1.0 - smoothstep(0.6, 1.0, life));
      return vec3(offset / max(radius, 0.001), inside);
    }

    void main() {
      vec2 uv = vUv;
      float rim = 0.0;
      if (uDrops > 0.01) {
        vec3 a = drops(vUv, 9.0);
        vec3 b = drops(vUv + 0.37, 19.0);
        // A drop is a small lens: it shows the picture flipped around its centre.
        uv -= (a.xy * a.z * 0.035 + b.xy * b.z * 0.018) * uDrops;
        rim = (a.z * smoothstep(0.5, 1.0, length(a.xy)) + b.z * smoothstep(0.5, 1.0, length(b.xy))) * uDrops;
      }
      vec3 color = texture2D(tDiffuse, uv).rgb * (1.0 - rim * 0.22);

      float grey = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(grey), color, uSaturation);
      color = (color - 0.5) * uContrast + 0.5;
      color *= mix(vec3(1.0), uTint, smoothstep(0.1, 0.9, grey));

      vec2 centred = (vUv - 0.5) * vec2(uAspect, 1.0);
      float corner = dot(centred, centred) / (0.25 * (uAspect * uAspect + 1.0));
      color *= 1.0 - uVignette * smoothstep(0.25, 1.0, corner);
      color += (hash32(gl_FragCoord.xy + fract(uTime * 7.3) * 431.0).x - 0.5) * uGrain;
      gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
    }
  `,
};

/** The chain of full-screen effects between the scene and the screen. */
export class PostProcessing {
  constructor({ webgl, scene, camera, settings }) {
    this.webgl = webgl;
    this.settings = settings;
    this.composer = new EffectComposer(webgl);
    this.renderPass = new RenderPass(scene, camera);
    this.occlusion = new AmbientOcclusionPass(scene, camera, settings.ambientOcclusion);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, settings.bloom.radius, 1.5);
    // Bloom is soft anyway, so the cheaper presets work it out from a smaller picture.
    this.bloomScale = 1;
    const sizeBloom = this.bloom.setSize.bind(this.bloom);
    this.bloom.setSize = (width, height) => sizeBloom(Math.round(width * this.bloomScale), Math.round(height * this.bloomScale));
    this.output = new OutputPass();
    this.smaa = new SMAAPass();
    this.fxaa = new FXAAPass();
    this.grade = new ShaderPass(gradeShader);
    for (const pass of [this.renderPass, this.occlusion, this.bloom, this.output, this.smaa, this.fxaa, this.grade]) {
      this.composer.addPass(pass);
    }
  }

  /** Takes effect on the sizes at the next resize. */
  setQuality({ ao, bloom, bloomScale, antialias }) {
    this.occlusion.enabled = ao;
    this.renderPass.enabled = !ao;
    this.bloom.enabled = bloom;
    this.bloomScale = bloomScale;
    this.smaa.enabled = antialias === 'smaa';
    this.fxaa.enabled = antialias === 'fxaa';
  }

  resize(width, height, pixelRatio) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.grade.uniforms.uAspect.value = width / height;
  }

  /** Follows the time of day. drops: strength of water on the screen, 0 to 1. */
  update(dt, environment, drops) {
    const { bloom, vignette, grain } = this.settings;
    this.bloom.strength = environment.bloom * bloom.strength;
    this.bloom.threshold = environment.bloomThreshold;
    const { uniforms } = this.grade;
    uniforms.uTime.value = (uniforms.uTime.value + dt) % 600;
    uniforms.uSaturation.value = environment.saturation;
    uniforms.uContrast.value = environment.contrast;
    uniforms.uTint.value.copy(environment.tintColor).convertLinearToSRGB();
    uniforms.uVignette.value = vignette;
    uniforms.uGrain.value = grain;
    uniforms.uDrops.value = drops;
  }

  render() {
    this.composer.render();
  }

  dispose() {
    for (const pass of this.composer.passes) pass.dispose?.();
    this.composer.dispose();
  }
}

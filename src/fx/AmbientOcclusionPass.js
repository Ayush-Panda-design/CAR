import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const occlusionShader = /* glsl */ `
  uniform sampler2D uDepth;
  uniform mat4 uProjection;
  uniform mat4 uInverseProjection;
  uniform vec2 uTexel;
  uniform float uRadius;
  uniform float uMaxDistance;
  varying vec2 vUv;

  vec3 viewPosition(vec2 uv) {
    vec4 p = uInverseProjection * vec4(vec3(uv, texture2D(uDepth, uv).r) * 2.0 - 1.0, 1.0);
    return p.xyz / p.w;
  }

  void main() {
    if (texture2D(uDepth, vUv).r >= 1.0) { gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0); return; }
    vec3 p = viewPosition(vUv);
    float distance = -p.z;
    if (distance > uMaxDistance) { gl_FragColor = vec4(1.0, distance, 0.0, 1.0); return; }

    // The surface direction comes from the nearer neighbour on each side, so edges stay clean.
    vec3 right = viewPosition(vUv + vec2(uTexel.x, 0.0)) - p;
    vec3 left = p - viewPosition(vUv - vec2(uTexel.x, 0.0));
    vec3 up = viewPosition(vUv + vec2(0.0, uTexel.y)) - p;
    vec3 down = p - viewPosition(vUv - vec2(0.0, uTexel.y));
    vec3 normal = normalize(cross(abs(right.z) < abs(left.z) ? right : left, abs(up.z) < abs(down.z) ? up : down));

    float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
    vec2 reach = vec2(uProjection[0][0], uProjection[1][1]) * uRadius / distance * 0.5;
    reach = min(reach, vec2(0.12));
    float blocked = 0.0;
    for (int i = 0; i < 12; i++) {
      float t = (float(i) + 0.5) / 12.0;
      float angle = spin + float(i) * 2.3999632;
      vec3 v = viewPosition(vUv + vec2(cos(angle), sin(angle)) * reach * t) - p;
      float d2 = dot(v, v);
      blocked += max(0.0, dot(v, normal) * inversesqrt(d2 + 0.0001) - 0.08) * max(0.0, 1.0 - d2 / (uRadius * uRadius * 4.0));
    }
    float fade = smoothstep(uMaxDistance * 0.6, uMaxDistance, distance);
    gl_FragColor = vec4(mix(clamp(1.0 - blocked / 12.0 * 2.6, 0.0, 1.0), 1.0, fade), distance, 0.0, 1.0);
  }
`;

const combineShader = /* glsl */ `
  uniform sampler2D uColor;
  uniform sampler2D uOcclusion;
  uniform vec2 uTexel;
  uniform float uStrength;
  varying vec2 vUv;

  void main() {
    // Blur the noisy half-size result without bleeding across depth edges.
    float depth = texture2D(uOcclusion, vUv).g;
    float sum = 0.0;
    float total = 0.0;
    for (int x = -2; x < 2; x++) {
      for (int y = -2; y < 2; y++) {
        vec2 s = texture2D(uOcclusion, vUv + (vec2(x, y) + 0.5) * uTexel).rg;
        float weight = max(0.001, 1.0 - abs(s.g - depth) / (depth * 0.04 + 0.05));
        sum += s.r * weight;
        total += weight;
      }
    }
    vec4 color = texture2D(uColor, vUv);
    gl_FragColor = vec4(color.rgb * mix(1.0, sum / total, uStrength), color.a);
  }
`;

/**
 * Draws the scene with a depth buffer and darkens creases and contact points from it.
 * Replaces the plain render pass when ambient occlusion is on.
 */
export class AmbientOcclusionPass extends Pass {
  constructor(scene, camera, settings) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.settings = settings;
    this.needsSwap = false;

    this.color = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.color.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.occlusion = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    });
    const material = (fragmentShader, uniforms) => new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false,
    });
    this.occlusionMaterial = material(occlusionShader, {
      uDepth: { value: this.color.depthTexture },
      uProjection: { value: camera.projectionMatrix },
      uInverseProjection: { value: camera.projectionMatrixInverse },
      uTexel: { value: new THREE.Vector2() },
      uRadius: { value: 1 },
      uMaxDistance: { value: 100 },
    });
    this.combineMaterial = material(combineShader, {
      uColor: { value: this.color.texture },
      uOcclusion: { value: this.occlusion.texture },
      uTexel: { value: new THREE.Vector2() },
      uStrength: { value: 1 },
    });
    this.quad = new FullScreenQuad();
  }

  setSize(width, height) {
    const halfWidth = Math.max(1, Math.round(width / 2));
    const halfHeight = Math.max(1, Math.round(height / 2));
    this.color.setSize(width, height);
    this.occlusion.setSize(halfWidth, halfHeight);
    this.occlusionMaterial.uniforms.uTexel.value.set(1 / width, 1 / height);
    this.combineMaterial.uniforms.uTexel.value.set(1 / halfWidth, 1 / halfHeight);
  }

  render(webgl, writeBuffer, readBuffer) {
    const { radius, strength, maxDistance } = this.settings;
    this.occlusionMaterial.uniforms.uRadius.value = radius;
    this.occlusionMaterial.uniforms.uMaxDistance.value = maxDistance;
    this.combineMaterial.uniforms.uStrength.value = strength;

    webgl.setRenderTarget(this.color);
    webgl.render(this.scene, this.camera);

    this.quad.material = this.occlusionMaterial;
    webgl.setRenderTarget(this.occlusion);
    this.quad.render(webgl);

    this.quad.material = this.combineMaterial;
    webgl.setRenderTarget(this.renderToScreen ? null : readBuffer);
    this.quad.render(webgl);
  }

  dispose() {
    this.color.depthTexture.dispose();
    this.color.dispose();
    this.occlusion.dispose();
    this.occlusionMaterial.dispose();
    this.combineMaterial.dispose();
    this.quad.dispose();
  }
}

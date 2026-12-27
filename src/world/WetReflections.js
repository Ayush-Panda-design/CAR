import * as THREE from 'three';

/** Objects on this layer appear in the reflection. Lights must be on it as well. */
export const REFLECT_LAYER = 1;
/** Props and the car, which only the higher presets reflect: many triangles and draw calls. */
export const REFLECT_DETAIL_LAYER = 2;

/**
 * The cheap planar fake behind wet roads: the city is drawn once more, at low resolution,
 * from below the road. Road materials look their pixel up in that picture.
 */
export class WetReflections {
  constructor(webgl, scene, uniforms) {
    this.webgl = webgl;
    this.scene = scene;
    this.uniforms = uniforms;
    this.scale = 0;
    this.width = 1;
    this.height = 1;
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    });
    this.blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    this.blank.needsUpdate = true;
    this.camera = new THREE.PerspectiveCamera();
    this.camera.layers.set(REFLECT_LAYER);
    this.position = new THREE.Vector3();
    this.target3 = new THREE.Vector3();
    this.rotation = new THREE.Matrix4();
    uniforms.uReflectMap.value = this.blank;
  }

  /** Adds an object and its children to the reflection. */
  static include(object, layer = REFLECT_LAYER) {
    object.traverse((child) => child.layers.enable(layer));
  }

  /** scale: share of the screen's resolution, 0 to switch reflections off. */
  configure(scale, width, height, detail) {
    if (detail) this.camera.layers.enable(REFLECT_DETAIL_LAYER);
    else this.camera.layers.disable(REFLECT_DETAIL_LAYER);
    this.scale = scale;
    this.width = width;
    this.height = height;
    if (scale > 0) this.target.setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  }

  render(camera, wetness) {
    const { uniforms, webgl } = this;
    if (this.scale === 0 || wetness < 0.02) {
      uniforms.uReflectStrength.value = 0;
      uniforms.uReflectMap.value = this.blank;
      return;
    }

    // The same view, mirrored in the road.
    const mirrored = this.camera;
    camera.updateMatrixWorld();
    this.position.setFromMatrixPosition(camera.matrixWorld);
    this.rotation.extractRotation(camera.matrixWorld);
    this.target3.set(0, 0, -1).applyMatrix4(this.rotation).add(this.position);
    this.target3.y = -this.target3.y;
    mirrored.up.set(0, 1, 0).applyMatrix4(this.rotation);
    mirrored.up.y = -mirrored.up.y;
    mirrored.position.set(this.position.x, -this.position.y, this.position.z);
    mirrored.lookAt(this.target3);
    mirrored.near = camera.near;
    mirrored.far = camera.far;
    mirrored.updateMatrixWorld();
    mirrored.projectionMatrix.copy(camera.projectionMatrix);
    mirrored.projectionMatrixInverse.copy(camera.projectionMatrixInverse);

    uniforms.uReflectMatrix.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(mirrored.projectionMatrix)
      .multiply(mirrored.matrixWorldInverse);

    uniforms.uReflectMap.value = this.blank;
    const { autoUpdate } = webgl.shadowMap;
    webgl.shadowMap.autoUpdate = false;
    webgl.setRenderTarget(this.target);
    webgl.clear();
    webgl.render(this.scene, mirrored);
    webgl.setRenderTarget(null);
    webgl.shadowMap.autoUpdate = autoUpdate;
    uniforms.uReflectMap.value = this.target.texture;
    uniforms.uReflectStrength.value = 1;
  }

  dispose() {
    this.target.dispose();
    this.blank.dispose();
  }
}

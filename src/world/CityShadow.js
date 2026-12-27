import * as THREE from 'three';

/**
 * Shadow map of all buildings, covering the whole city. The sun only moves when the time of
 * day changes, so the map is drawn once per change and costs nothing per frame. The regular
 * shadow map then only has to cover small objects near the player.
 */
export class CityShadow {
  constructor(webgl, uniforms, box) {
    this.webgl = webgl;
    this.uniforms = uniforms;
    this.box = box;
    this.camera = new THREE.OrthographicCamera();
    this.scene = new THREE.Scene();
    this.scene.matrixWorldAutoUpdate = false;
    this.material = new THREE.MeshBasicMaterial({ colorWrite: false });
    this.target = null;
  }

  setCasters(meshes) {
    this.scene.clear();
    for (const source of meshes) {
      source.updateWorldMatrix(true, false);
      const caster = new THREE.Mesh(source.geometry, this.material);
      caster.matrixAutoUpdate = false;
      caster.matrixWorld.copy(source.matrixWorld);
      caster.frustumCulled = false;
      this.scene.add(caster);
    }
  }

  setSize(size) {
    if (this.target?.width === size) return;
    this.target?.dispose();
    const depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
    depthTexture.compareFunction = THREE.LessEqualCompare;
    depthTexture.minFilter = THREE.LinearFilter;
    depthTexture.magFilter = THREE.LinearFilter;
    // Colour is never written; a one-byte format keeps the unused buffer small.
    this.target = new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat, depthTexture });
    this.uniforms.uCityShadowMap.value = depthTexture;
    this.uniforms.uCityShadowTexel.value = 1 / size;
  }

  render(sunDirection) {
    const { camera, box } = this;
    const center = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() / 2;
    camera.position.copy(center).addScaledVector(sunDirection, radius * 1.1);
    camera.lookAt(center);
    camera.updateMatrixWorld();

    // Fit the frustum tightly around the city as the sun sees it.
    const seen = box.clone().applyMatrix4(camera.matrixWorldInverse);
    camera.left = seen.min.x;
    camera.right = seen.max.x;
    camera.bottom = seen.min.y;
    camera.top = seen.max.y;
    camera.near = Math.max(0.1, -seen.max.z - 5);
    camera.far = -seen.min.z + 5;
    camera.updateProjectionMatrix();

    this.uniforms.uCityShadowMatrix.value
      .makeTranslation(0.5, 0.5, 0.5)
      .scale(new THREE.Vector3(0.5, 0.5, 0.5))
      .multiply(camera.projectionMatrix)
      .multiply(camera.matrixWorldInverse);

    const previous = this.webgl.getRenderTarget();
    const shadowsEnabled = this.webgl.shadowMap.enabled;
    this.webgl.shadowMap.enabled = false;
    this.webgl.setRenderTarget(this.target);
    this.webgl.clear();
    this.webgl.render(this.scene, camera);
    this.webgl.setRenderTarget(previous);
    this.webgl.shadowMap.enabled = shadowsEnabled;
  }

  dispose() {
    this.target?.dispose();
    this.material.dispose();
    this.scene.clear();
  }
}

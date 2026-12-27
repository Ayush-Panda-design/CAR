import * as THREE from 'three';
import { PostProcessing } from '../fx/PostProcessing.js';
import { Events } from './events.js';

/** Owns the WebGL renderer and post-processing, and keeps them matched to the window size. */
export class Renderer {
  constructor({ settings, post, quality, container, scene, camera, bus }) {
    this.quality = quality;
    this.scene = scene;
    this.camera = camera;
    this.bus = bus;

    this.webgl = new THREE.WebGLRenderer({
      antialias: settings.antialias,
      powerPreference: settings.powerPreference,
    });
    this.webgl.outputColorSpace = THREE.SRGBColorSpace;
    this.webgl.toneMapping = THREE.ACESFilmicToneMapping;
    this.webgl.shadowMap.enabled = true;
    // Soft PCF: three.js removed PCFSoftShadowMap and made PCFShadowMap the soft filter.
    this.webgl.shadowMap.type = THREE.PCFShadowMap;
    // A frame is several renders, so the counters are reset once per frame by hand.
    this.webgl.info.autoReset = false;

    container.appendChild(this.webgl.domElement);
    this.post = new PostProcessing({ webgl: this.webgl, scene, camera, settings: post });
    this.post.setQuality(quality.preset);

    this.resize = this.resize.bind(this);
    window.addEventListener('resize', this.resize);
    this.unsubscribers = [
      bus.on(Events.QUALITY_CHANGED, () => {
        this.post.setQuality(this.quality.preset);
        this.resize();
      }),
    ];
    this.resize();
  }

  resize() {
    // A minimised window can report a height of zero, which would break the aspect ratio.
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const pixelRatio = Math.min(window.devicePixelRatio, this.quality.preset.maxPixelRatio);

    this.webgl.setPixelRatio(pixelRatio);
    this.webgl.setSize(width, height);
    this.post.resize(width, height, pixelRatio);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.bus.emit(Events.RENDERER_RESIZED, { width, height, pixelRatio });
  }

  /** Size of the picture in device pixels. */
  get drawingSize() {
    return this.webgl.getDrawingBufferSize(new THREE.Vector2());
  }

  /** Compiles all materials up front so the first frames do not stutter. */
  compile() {
    // Shaders differ between drawing to the screen and to a buffer; the game uses buffers.
    this.webgl.setRenderTarget(this.post.composer.readBuffer);
    const done = this.webgl.compileAsync(this.scene, this.camera);
    this.webgl.setRenderTarget(null);
    return done;
  }

  render() {
    this.post.render();
  }

  dispose() {
    window.removeEventListener('resize', this.resize);
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.post.dispose();
    this.webgl.dispose();
    this.webgl.domElement.remove();
  }
}

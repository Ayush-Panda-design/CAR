import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildBody, createProfileSampler } from './bodyBuilder.js';
import { createCarMaterials, createSignTexture } from './carMaterials.js';
import { createCrackLayer } from './Damage.js';
import { GeometryBag } from './GeometryBag.js';
import { buildWheel } from './wheelBuilder.js';

const WHEEL_NAMES = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'];

/**
 * What a car looks like. Built from the car's data, or loaded from the glTF file named by
 * car.model. Such a file has its origin on the ground between the axles, faces -Z, and has
 * four nodes named wheel_fl, wheel_fr, wheel_rl and wheel_rr with their pivots at the hubs.
 * Materials named paint and glass are replaced by the game's own.
 *
 * A node named steering_wheel, if present, turns with the steering.
 *
 * root follows the physics body. Its children are positioned relative to the ground.
 * tilt leans the body without moving the wheels; body holds everything that leans.
 */
export class CarModel {
  constructor(car, cityMaterials, envMap) {
    this.car = car;
    this.cityMaterials = cityMaterials;
    this.materials = createCarMaterials(car);
    if (car.body.taxi) {
      this.signTexture = createSignTexture('TAXI');
      this.materials.sign.map = this.signTexture;
      this.materials.sign.emissiveMap = this.signTexture;
    }
    for (const material of Object.values(this.materials)) {
      material.envMap = envMap;
      cityMaterials.patch(material);
    }
    this.root = new THREE.Group();
    this.root.name = car.name;
    this.chassis = new THREE.Group();
    this.root.add(this.chassis);
    this.tilt = new THREE.Group();
    this.body = new THREE.Group();
    this.tilt.add(this.body);
    this.chassis.add(this.tilt);
    this.steeringWheel = null;
    this.crackLayer = null;
    this.wheels = [];
    this.disposed = false;

    this.buildProcedural();
    if (car.model) this.loadModel(car.model);
  }

  buildProcedural() {
    const bag = new GeometryBag();
    this.anchors = buildBody(bag, this.car);
    // The painted parts get extra vertices, so that dents have something to bend.
    this.body.add(...bag.build(this.materials, { creased: ['paint'], tessellated: { paint: 0.22, trim: 0.3 } }));
    this.addSteeringWheel();
    this.addCrackLayer();
    for (let i = 0; i < 4; i += 1) {
      const wheel = buildWheel(this.car, i % 2 === 0 ? -1 : 1, this.materials);
      this.wheels.push(wheel);
      this.chassis.add(wheel.pivot);
    }
    this.setShadows();
  }

  /** Swaps the procedural car for a file. The procedural car stays if the file cannot be used. */
  async loadModel(url) {
    try {
      const { scene } = await new GLTFLoader().loadAsync(url);
      if (this.disposed) return;
      const wheels = WHEEL_NAMES.map((name) => scene.getObjectByName(name));
      if (wheels.some((wheel) => !wheel)) throw new Error(`it needs nodes named ${WHEEL_NAMES.join(', ')}`);

      disposeGeometries(this.chassis);
      this.chassis.clear();
      this.body.clear();
      this.disposeCrackLayer();
      this.chassis.add(this.tilt);
      this.wheels = wheels.map((spin) => {
        const pivot = new THREE.Group();
        spin.removeFromParent();
        spin.position.set(0, 0, 0);
        pivot.add(spin);
        this.chassis.add(pivot);
        return { pivot, spin };
      });
      scene.traverse((object) => this.adoptMaterial(object));
      for (const { spin } of this.wheels) spin.traverse((object) => this.adoptMaterial(object));
      this.body.add(scene);
      this.steeringWheel = scene.getObjectByName('steering_wheel') ?? null;
      this.setShadows();
    } catch (error) {
      console.warn(`Could not use the car model ${url}: ${error.message}`);
    }
  }

  addSteeringWheel() {
    const { height } = this.car.dimensions;
    const { windshieldBase } = this.car.body.cabin;
    const deck = createProfileSampler(this.car.body.profile)(windshieldBase).deck;
    const bag = new GeometryBag();
    bag.add('trim', new THREE.TorusGeometry(0.17, 0.024, 8, 28));
    bag.box('trim', 0.33, 0.035, 0.022, 0, 0, 0);
    bag.box('trim', 0.035, 0.17, 0.022, 0, -0.085, 0);
    bag.box('chrome', 0.075, 0.075, 0.035, 0, 0, 0.004);
    this.steeringWheel = new THREE.Group();
    this.steeringWheel.add(...bag.build(this.materials));
    const column = new THREE.Group();
    column.position.set(-0.36, Math.min(deck + 0.07, height - 0.3), windshieldBase + 0.56);
    column.rotation.x = -0.3;
    column.add(this.steeringWheel);
    this.body.add(column);
  }

  addCrackLayer() {
    const { width, height } = this.car.dimensions;
    const { windshieldBase, windshieldTop, beltWidth, roofWidth } = this.car.body.cabin;
    const base = createProfileSampler(this.car.body.profile)(windshieldBase).deck;
    const belt = (beltWidth * width) / 2;
    const roof = (roofWidth * width) / 2;
    const top = height - 0.035;
    this.crackLayer = createCrackLayer([
      [-belt, base, windshieldBase], [belt, base, windshieldBase], [roof, top, windshieldTop], [-roof, top, windshieldTop],
    ]);
    this.crackLayer.material.envMap = this.materials.paint.envMap;
    this.cityMaterials.patch(this.crackLayer.material);
    this.body.add(this.crackLayer.mesh);
  }

  disposeCrackLayer() {
    if (!this.crackLayer) return;
    this.crackLayer.mesh.geometry.dispose();
    this.crackLayer.material.dispose();
    this.crackLayer.texture.dispose();
    this.crackLayer = null;
  }

  adoptMaterial(object) {
    if (!object.isMesh) return;
    const own = this.materials[object.material.name];
    if (own) object.material = own;
    else this.cityMaterials.patch(object.material);
  }

  setShadows() {
    this.chassis.traverse((object) => {
      if (!object.isMesh) return;
      object.castShadow = object.material !== this.materials.glass;
      object.receiveShadow = true;
    });
  }

  /** state: { head, braking, reversing, left, right, night }, from CarLights. */
  setLights({ head, braking, reversing, left, right, night }) {
    const { materials } = this;
    materials.headlight.emissiveIntensity = head ? 1.6 + night * 2 : 0.15;
    materials.taillight.emissiveIntensity = (braking ? 3.2 : 0.15) + (head ? 0.9 : 0);
    materials.reverseLight.emissiveIntensity = reversing ? 2.4 : 0;
    materials.indicatorLeft.emissiveIntensity = left ? 3 : 0;
    materials.indicatorRight.emissiveIntensity = right ? 3 : 0;
    materials.sign.emissiveIntensity = 0.3 + night * 0.9;
  }

  setPaint(color) {
    this.materials.paint.color.set(color);
  }

  dispose() {
    this.disposed = true;
    this.root.removeFromParent();
    disposeGeometries(this.root);
    for (const material of Object.values(this.materials)) material.dispose();
    this.signTexture?.dispose();
    this.disposeCrackLayer();
  }
}

function disposeGeometries(object) {
  object.traverse((child) => child.geometry?.dispose());
}

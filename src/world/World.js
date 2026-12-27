import * as THREE from 'three';
import { Events } from '../core/events.js';
import { Bridge } from './Bridge.js';
import { planBuildings } from './BuildingPlanner.js';
import { BuildingChunks } from './BuildingChunks.js';
import { createCityLayout, getBridgeDeckHeight } from './CityLayout.js';
import { CityShadow } from './CityShadow.js';
import { InstancePools } from './InstancePools.js';
import { createBackdrop, createSpireCrown } from './Landmarks.js';
import { CityMaterials } from './materials.js';
import { NeonSigns } from './NeonSigns.js';
import { Park } from './Park.js';
import { Plaza } from './Plaza.js';
import { createPropGeometries } from './propModels.js';
import { planBuildingProps, planStreetProps } from './PropPlanner.js';
import { RoadGraph } from './RoadGraph.js';
import { createRoads } from './Roads.js';
import { StaticColliders } from './StaticColliders.js';
import { REFLECT_DETAIL_LAYER, WetReflections } from './WetReflections.js';

const CHUNKS_PER_TASK = 14;
const SHADOW_BOX_TOP = 440; // m, above the highest building
const SHADOW_STEP = Math.cos((1.5 * Math.PI) / 180); // the sun must move this far before shadows are redrawn
const LAMP_HEADS = { lamp: [0, 8.9, 2.72], parkLamp: [0, 3.6, 0] };

/** Builds the city and keeps it up to date as the camera moves. */
export class World {
  constructor({ scene, webgl, physics, config, quality, bus }) {
    this.scene = scene;
    this.webgl = webgl;
    this.physics = physics;
    this.config = config;
    this.quality = quality;
    this.root = new THREE.Group();
    this.root.name = 'World';
    this.materials = new CityMaterials(quality.preset.anisotropy);

    this.shadowSun = new THREE.Vector3();
    this.unsubscribers = [
      bus.on(Events.QUALITY_CHANGED, () => this.updateCityShadow()),
    ];
  }

  /** Shared shader inputs, such as the time and the sun direction. */
  get uniforms() {
    return this.materials.uniforms;
  }

  /** Building the city takes a moment, so it is split into loading steps. */
  createLoadingTasks() {
    const { config } = this;
    const { seed } = config;
    return [
      {
        label: 'Surveying the grid',
        run: () => {
          this.layout = createCityLayout(config);
          this.graph = new RoadGraph(this.layout, config);
          this.buildings = planBuildings(this.layout, config, seed);
          this.colliders = new StaticColliders(this.physics, config.colliders);
          this.pools = new InstancePools(config.props);
          this.setPlazaLight();
        },
      },
      {
        label: 'Paving the avenues',
        run: () => {
          const roads = createRoads(this.layout, this.graph, config, this.materials);
          this.manholes = roads.userData.manholes;
          this.root.add(roads);
          this.root.add(this.createWaterMesh());
        },
      },
      {
        label: 'Raising the skyline',
        run: async () => {
          this.chunks = new BuildingChunks(this.buildings, config.buildings.chunkSize, this.materials.facade);
          while (this.chunks.buildNext(CHUNKS_PER_TASK)) await new Promise((resolve) => setTimeout(resolve, 0));
          this.root.add(this.chunks.group);
        },
      },
      {
        label: 'Planting the park',
        run: () => {
          const extraColliders = [];
          this.park = new Park(this.layout.park, this.materials, seed);
          this.park.plantInstances(this.pools, extraColliders);
          this.colliders.addAll(extraColliders);
          this.root.add(this.park.group);
        },
      },
      {
        label: 'Stringing the bridge',
        run: () => {
          this.bridge = new Bridge(this.layout.bridge, config, this.materials);
          this.crown = createSpireCrown(this.buildings.find((building) => building.isSpire), this.materials);
          this.backdrop = createBackdrop(this.layout, config, this.materials, seed);
          this.root.add(this.bridge.group, this.crown, this.backdrop);
          this.colliders.addAll(this.bridge.colliders);
        },
      },
      {
        label: 'Switching on the billboards',
        run: () => {
          this.plaza = new Plaza(this.layout.plaza, this.buildings, this.materials, seed, this.quality.preset.anisotropy);
          this.root.add(this.plaza.group);
        },
      },
      {
        label: 'Placing hydrants and street lamps',
        run: () => {
          planStreetProps(this.layout, this.graph, config, this.pools, seed);
          planBuildingProps(this.buildings, config, this.pools, seed);
          const heads = Object.entries(LAMP_HEADS).flatMap(([name, offset]) => this.pools.pointsOf(name, offset));
          this.lampHeads = new Float32Array(heads);
          this.neon = new NeonSigns({
            buildings: this.buildings,
            plaza: this.layout.plaza,
            uniforms: this.uniforms,
            settings: config.neon,
            seed,
            anisotropy: this.quality.preset.anisotropy,
          });
          this.root.add(this.neon.mesh);
          this.pools.build(createPoolDefinitions(createPropGeometries(), this.materials));
          this.root.add(this.pools.group);
          this.colliders.addLayout(this.layout, this.buildings, config.curb.height);
          this.colliders.build();
        },
      },
      {
        label: 'Casting long shadows',
        run: () => {
          this.scene.add(this.root);
          const { land } = this.layout;
          const box = new THREE.Box3(
            new THREE.Vector3(land.minX, 0, land.minZ), new THREE.Vector3(land.maxX, SHADOW_BOX_TOP, land.maxZ),
          );
          this.cityShadow = new CityShadow(this.webgl, this.uniforms, box);
          this.cityShadow.setCasters([...this.chunks.getShadowMeshes(), this.crown]);
          this.updateCityShadow();

          // What shows up in the wet road: everything that stands above it.
          for (const object of [this.chunks.group, this.plaza.group, this.park.group, this.bridge.group,
            this.crown, this.backdrop, this.neon.mesh]) WetReflections.include(object);
          WetReflections.include(this.pools.group, REFLECT_DETAIL_LAYER);
        },
      },
    ];
  }

  setPlazaLight() {
    const { x, z, glowRadius, glowColor, glowStrength } = this.layout.plaza;
    this.uniforms.uPlaza.value.set(x, z, glowRadius, glowStrength);
    this.uniforms.uPlazaColor.value.set(glowColor);
  }

  createWaterMesh() {
    const size = 9000;
    const geometry = new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, this.materials.water);
    mesh.name = 'Water';
    mesh.position.y = this.config.shore.waterLevel;
    return mesh;
  }

  updateCityShadow() {
    if (!this.cityShadow) return;
    this.cityShadow.setSize(this.quality.preset.cityShadowMapSize);
    this.shadowSun.copy(this.uniforms.uSunDirection.value);
    this.cityShadow.render(this.shadowSun);
  }

  /** Redraws the buildings' shadows once the sun has moved enough to show. */
  followSun() {
    if (this.shadowSun.dot(this.uniforms.uSunDirection.value) < SHADOW_STEP) this.updateCityShadow();
  }

  /** Height of the drivable surface at a point. */
  getGroundHeight(x, z) {
    const { bridge } = this.layout;
    return Math.abs(z - bridge.z) <= bridge.halfWidth ? getBridgeDeckHeight(bridge, x) : 0;
  }

  /** Where the player's car starts: { x, y, z, heading }. */
  getSpawnPoint({ avenue, laneOffset, z, heading }) {
    const x = this.layout.avenues[avenue] + laneOffset;
    return { x, y: this.getGroundHeight(x, z), z, heading };
  }

  /** The closest place in a lane, facing along it: { x, y, z, heading }. */
  getResetPoint(position, heading) {
    const point = this.graph.nearestLanePoint(position.x, position.z, heading);
    point.y = this.getGroundHeight(point.x, point.z);
    return point;
  }

  /** Runs before each physics step. */
  fixedUpdate(playerPosition) {
    this.colliders.update(playerPosition);
  }

  /** Runs once per frame, after the camera has moved. */
  update(dt, camera) {
    this.uniforms.uTime.value += dt;
    camera.updateMatrixWorld();
    this.chunks.update(camera.position, this.quality.preset);
    this.pools.update(camera, this.quality.preset.propDistanceScale);
  }

  dispose() {
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.scene.remove(this.root);
    this.root.traverse((object) => object.geometry?.dispose());
    this.chunks?.dispose();
    this.pools?.dispose();
    this.plaza?.dispose();
    this.neon?.dispose();
    this.park?.dispose();
    this.cityShadow?.dispose();
    this.colliders?.dispose();
    this.materials.dispose();
  }
}

/** Decides how each prop model is drawn. Most models have a source of the same name. */
function createPoolDefinitions(geometries, materials) {
  const special = {
    treeNear: { source: 'tree', material: materials.foliage },
    treeFar: { source: 'tree', material: materials.foliage, from: 'treeNear', castShadow: false },
    lampPool: { material: materials.lampPool, castShadow: false },
    treePit: { castShadow: false },
  };
  return Object.entries(geometries).map(([name, geometry]) => ({
    name, source: name, geometry, material: materials.props, castShadow: true, ...special[name],
  }));
}

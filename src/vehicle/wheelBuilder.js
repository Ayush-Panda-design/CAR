import * as THREE from 'three';
import { GeometryBag } from './GeometryBag.js';

const RIM_SHARE = 0.69; // rim radius as a share of the tire radius

/**
 * One wheel as separate parts:
 *   pivot (moves with the suspension and steers)
 *     spin (rolls): tire, rim, brake disc
 *     caliper (does not roll)
 * side is -1 for the left wheels and 1 for the right wheels.
 */
export function buildWheel(car, side, materials) {
  const { wheelRadius: radius, wheelWidth: width } = car.dimensions;
  const rim = radius * RIM_SHARE;
  const face = (side * width) / 2; // outer face of the wheel
  const bag = new GeometryBag();

  const profile = [
    [rim, -0.5], [radius * 0.9, -0.5], [radius * 0.975, -0.43], [radius, -0.33], [radius, 0.33],
    [radius * 0.975, 0.43], [radius * 0.9, 0.5], [rim, 0.5],
  ].map(([r, axial]) => new THREE.Vector2(r, axial * width));
  bag.add('tire', new THREE.LatheGeometry(profile, 30).rotateZ(-Math.PI / 2));
  for (const groove of [-0.18, 0, 0.18]) {
    bag.add('tread', new THREE.TorusGeometry(radius - 0.001, 0.006, 4, 30).rotateY(Math.PI / 2).translate(groove * width, 0, 0));
  }

  const barrel = [[rim * 0.93, -0.46], [rim * 0.93, 0.36], [rim, 0.42], [rim, 0.5]]
    .map(([r, axial]) => new THREE.Vector2(r, axial * width));
  bag.add('rim', new THREE.LatheGeometry(barrel, 28).rotateZ(-side * Math.PI / 2));
  bag.add('rim', new THREE.TorusGeometry(rim * 0.965, 0.016, 6, 30).rotateY(Math.PI / 2).translate(face * 0.97, 0, 0));
  bag.add('rim', new THREE.CylinderGeometry(rim * 0.22, rim * 0.27, width * 0.22, 14).rotateZ(-side * Math.PI / 2).translate(face * 0.72, 0, 0));
  const { spokes } = car.body.rims;
  for (let i = 0; i < spokes; i += 1) {
    const spoke = new THREE.BoxGeometry(0.035, rim * 0.78, rim * 0.62 / Math.sqrt(spokes) * 0.5);
    spoke.translate(face * 0.8, rim * 0.57, 0).rotateX((i / spokes) * Math.PI * 2);
    bag.add('rim', spoke);
  }
  bag.add('disc', new THREE.CylinderGeometry(rim * 0.78, rim * 0.78, 0.03, 24).rotateZ(Math.PI / 2).translate(face * 0.3, 0, 0));

  const pivot = new THREE.Group();
  const spin = new THREE.Group();
  spin.name = 'spin';
  spin.add(...bag.build(materials, { creased: ['tire', 'rim'] }));
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.06, rim * 0.5, rim * 0.34), materials.caliper);
  caliper.position.set(face * 0.42, 0, rim * 0.6);
  pivot.add(spin, caliper);
  return { pivot, spin };
}

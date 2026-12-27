import * as THREE from 'three';

/** Materials for one car. The paint and glass reflect the environment map. */
export function createCarMaterials(car) {
  const standard = (color, roughness, metalness, extra) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  return {
    paint: new THREE.MeshPhysicalMaterial({
      color: car.color, roughness: 0.38, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.75, side: THREE.DoubleSide,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x14252e, roughness: 0.04, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.03,
      transparent: true, opacity: 0.72, depthWrite: false,
    }),
    trim: standard(0x131517, 0.6, 0.2),
    interior: standard(0x1b1d20, 0.9, 0, { side: THREE.DoubleSide }),
    chrome: standard(0xd5d9de, 0.18, 0.95),
    plate: standard(0xe8e6da, 0.5, 0),
    headlight: standard(0xdfe6ee, 0.15, 0.3, { emissive: 0xfff2d8, emissiveIntensity: 0.4 }),
    taillight: standard(0x6a0c08, 0.25, 0.2, { emissive: 0xff1e10, emissiveIntensity: 0.4 }),
    reverseLight: standard(0xcfd3d6, 0.2, 0.2, { emissive: 0xffffff, emissiveIntensity: 0 }),
    indicatorLeft: standard(0x8a4a05, 0.25, 0.2, { emissive: 0xff8c10, emissiveIntensity: 0 }),
    indicatorRight: standard(0x8a4a05, 0.25, 0.2, { emissive: 0xff8c10, emissiveIntensity: 0 }),
    sign: standard(0xffffff, 0.4, 0, { emissive: 0xffffff, emissiveIntensity: 0.35 }),
    tire: standard(0x17181a, 0.88, 0),
    tread: standard(0x08090a, 1, 0),
    rim: standard(car.body.rims.color, 0.28, 0.85, { side: THREE.DoubleSide }),
    disc: standard(0x6d7076, 0.45, 0.8),
    caliper: standard(0xb3221c, 0.45, 0.3),
  };
}

/** Lettering for the taxi's roof sign. */
export function createSignTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 80;
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffe08a';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#141414';
  context.font = 'bold 62px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, canvas.width / 2, canvas.height / 2 + 4);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

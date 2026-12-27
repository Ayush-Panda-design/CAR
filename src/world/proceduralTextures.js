import * as THREE from 'three';
import { Random } from '../core/utils/random.js';

export function createCanvas(width, height = width) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** Tileable fractal noise as a Float32Array of values from 0 to 1. */
export function createNoise(size, cells, octaves, seed) {
  const random = new Random(seed);
  const result = new Float32Array(size * size);
  let amplitude = 1;
  let total = 0;
  let frequency = cells;
  for (let octave = 0; octave < octaves && frequency <= size; octave += 1) {
    const lattice = Float32Array.from({ length: frequency * frequency }, () => random.next());
    for (let y = 0; y < size; y += 1) {
      const fy = (y / size) * frequency;
      const y0 = Math.floor(fy);
      const y1 = (y0 + 1) % frequency;
      const ty = smooth(fy - y0);
      for (let x = 0; x < size; x += 1) {
        const fx = (x / size) * frequency;
        const x0 = Math.floor(fx);
        const x1 = (x0 + 1) % frequency;
        const tx = smooth(fx - x0);
        const top = lattice[y0 * frequency + x0] * (1 - tx) + lattice[y0 * frequency + x1] * tx;
        const bottom = lattice[y1 * frequency + x0] * (1 - tx) + lattice[y1 * frequency + x1] * tx;
        result[y * size + x] += (top * (1 - ty) + bottom * ty) * amplitude;
      }
    }
    total += amplitude;
    amplitude *= 0.55;
    frequency *= 2;
  }
  for (let i = 0; i < result.length; i += 1) result[i] /= total;
  return result;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

/** Creates a repeating texture from a function that returns [r, g, b], each 0 to 255. */
export function createPixelTexture(size, getPixel, { color = true, anisotropy = 1 } = {}) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = y * size + x;
      const [r, g, b] = getPixel(x, y, i);
      data[i * 4] = r;
      data[i * 4 + 1] = g;
      data[i * 4 + 2] = b;
      data[i * 4 + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(new Uint8Array(data.buffer), size, size);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createNormalTexture(size, heights, strength, anisotropy) {
  const at = (x, y) => heights[((y + size) % size) * size + ((x + size) % size)];
  return createPixelTexture(size, (x, y) => {
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
    const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
    const length = Math.hypot(dx, dy, 1);
    return [(dx / length + 1) * 127.5, (dy / length + 1) * 127.5, (1 / length + 1) * 127.5];
  }, { color: false, anisotropy });
}

export function createAsphaltTextures(anisotropy) {
  const size = 512;
  const grain = createNoise(size, 128, 3, 11);
  const patches = createNoise(size, 4, 4, 12);
  const cracks = createNoise(size, 6, 5, 13);
  const heights = new Float32Array(size * size);
  const map = createPixelTexture(size, (x, y, i) => {
    const crack = Math.max(0, 1 - Math.abs(cracks[i] - 0.5) * 90) * (patches[i] > 0.52 ? 1 : 0);
    heights[i] = grain[i] - crack * 0.7;
    const value = 66 + (grain[i] - 0.5) * 46 + (patches[i] - 0.5) * 30 - crack * 24;
    return [value, value * 1.005, value * 1.035];
  }, { anisotropy });
  return { map, normalMap: createNormalTexture(size, heights, 2.2, anisotropy) };
}

/** Concrete paving with four by four slabs per repeat. */
export function createSidewalkTexture(anisotropy) {
  const size = 512;
  const grain = createNoise(size, 128, 2, 21);
  const stains = createNoise(size, 5, 4, 22);
  const random = new Random(23);
  const tones = Array.from({ length: 16 }, () => random.range(-9, 9));
  const slab = size / 4;
  return createPixelTexture(size, (x, y, i) => {
    const edge = Math.min(x % slab, y % slab, slab - (x % slab), slab - (y % slab));
    const tone = tones[Math.floor(y / slab) * 4 + Math.floor(x / slab)];
    const value = 158 + tone + (grain[i] - 0.5) * 26 + (stains[i] - 0.5) * 38 - (edge < 2 ? 46 : 0);
    return [value, value * 0.985, value * 0.95];
  }, { anisotropy });
}

export function createGrassTexture(anisotropy) {
  const size = 512;
  const blades = createNoise(size, 128, 2, 31);
  const patches = createNoise(size, 6, 4, 32);
  return createPixelTexture(size, (x, y, i) => {
    const value = 0.72 + (blades[i] - 0.5) * 0.7 + (patches[i] - 0.5) * 0.12;
    return [112 * value + patches[i] * 8, 128 * value, 62 * value];
  }, { anisotropy });
}

/** General-purpose noise. Red is broad, green is medium and blue is fine. */
export function createNoiseTexture() {
  const size = 256;
  const broad = createNoise(size, 4, 5, 41);
  const medium = createNoise(size, 16, 4, 42);
  const fine = createNoise(size, 64, 3, 43);
  return createPixelTexture(size, (x, y, i) => [broad[i] * 255, medium[i] * 255, fine[i] * 255], { color: false });
}

export function createWaterNormalTexture() {
  const size = 256;
  return createNormalTexture(size, createNoise(size, 6, 5, 51), 7, 4);
}

/**
 * Packs square canvases into one texture array, so a single material can use all of them.
 * An optional mask canvas per layer supplies the alpha channel.
 */
export function createTextureArray(layers, size, anisotropy) {
  const data = new Uint8Array(size * size * 4 * layers.length);
  const rowLength = size * 4;
  layers.forEach(({ color, mask }, layer) => {
    const pixels = color.getContext('2d').getImageData(0, 0, size, size).data;
    const maskPixels = mask?.getContext('2d').getImageData(0, 0, size, size).data;
    for (let y = 0; y < size; y += 1) {
      // Canvas rows run downwards, while texture rows run upwards.
      const from = (size - 1 - y) * rowLength;
      const to = layer * size * rowLength + y * rowLength;
      data.set(pixels.subarray(from, from + rowLength), to);
      if (!maskPixels) continue;
      for (let x = 0; x < size; x += 1) data[to + x * 4 + 3] = maskPixels[from + x * 4];
    }
  });
  const texture = new THREE.DataArrayTexture(data, size, size, layers.length);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

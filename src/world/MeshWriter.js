import * as THREE from 'three';

/**
 * Collects quads and boxes into one geometry with the attributes the props material uses:
 * position, normal, colour, glow and UVs in metres.
 */
export class MeshWriter {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.colors = [];
    this.glows = [];
    this.uvs = [];
    this.indices = [];
    this.color = new THREE.Color();
  }

  /** Corners run counter-clockwise when seen from the front. */
  quad(a, b, c, d, color, { glow = [0, 0], uvScale = 1, uvs = null } = {}) {
    const first = this.positions.length / 3;
    const normal = faceNormal(a, b, d);
    this.color.set(color);
    [a, b, c, d].forEach((point, i) => {
      this.positions.push(...point);
      this.normals.push(...normal);
      this.colors.push(this.color.r, this.color.g, this.color.b);
      this.glows.push(...glow);
      if (uvs) this.uvs.push(...uvs[i]);
      else this.uvs.push(point[0] * uvScale, point[2] * uvScale);
    });
    this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  /** Flat, upward-facing convex polygon of [x, z] points. */
  polygon(points, y, color, uvScale = 1) {
    const first = this.positions.length / 3;
    this.color.set(color);
    for (const [x, z] of points) {
      this.positions.push(x, y, z);
      this.normals.push(0, 1, 0);
      this.colors.push(this.color.r, this.color.g, this.color.b);
      this.glows.push(0, 0);
      this.uvs.push(x * uvScale, z * uvScale);
    }
    for (let i = 1; i < points.length - 1; i += 1) this.indices.push(first, first + i, first + i + 1);
  }

  /** Box centred on x, z that stands on y0. Angle turns it around the vertical axis. */
  box(x, y0, z, width, height, depth, color, { angle = 0, glow } = {}) {
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    const corner = (sx, y, sz) => {
      const localX = (sx * width) / 2;
      const localZ = (sz * depth) / 2;
      return [x + localX * cosine + localZ * sine, y, z - localX * sine + localZ * cosine];
    };
    const y1 = y0 + height;
    const options = { glow };
    this.quad(corner(-1, y0, 1), corner(1, y0, 1), corner(1, y1, 1), corner(-1, y1, 1), color, options);
    this.quad(corner(1, y0, -1), corner(-1, y0, -1), corner(-1, y1, -1), corner(1, y1, -1), color, options);
    this.quad(corner(1, y0, 1), corner(1, y0, -1), corner(1, y1, -1), corner(1, y1, 1), color, options);
    this.quad(corner(-1, y0, -1), corner(-1, y0, 1), corner(-1, y1, 1), corner(-1, y1, -1), color, options);
    this.quad(corner(-1, y1, 1), corner(1, y1, 1), corner(1, y1, -1), corner(-1, y1, -1), color, options);
    this.quad(corner(-1, y0, -1), corner(1, y0, -1), corner(1, y0, 1), corner(-1, y0, 1), color, options);
  }

  build() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glows, 2));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setIndex(this.indices);
    return geometry;
  }
}

export function faceNormal(a, b, d) {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = d[0] - a[0];
  const vy = d[1] - a[1];
  const vz = d[2] - a[2];
  const x = uy * vz - uz * vy;
  const y = uz * vx - ux * vz;
  const z = ux * vy - uy * vx;
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

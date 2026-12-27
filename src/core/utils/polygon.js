/**
 * Helpers for convex polygons on the ground plane, stored as arrays of [x, z].
 *
 * Points run so that a flat polygon faces up (+Y). The outward normal of the edge from
 * a to b is therefore (-dz, dx).
 */

export function rectangle(minX, minZ, maxX, maxZ) {
  return [[minX, minZ], [minX, maxZ], [maxX, maxZ], [maxX, minZ]];
}

export function area(polygon) {
  let sum = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const [ax, az] = polygon[i];
    const [bx, bz] = polygon[(i + 1) % polygon.length];
    sum += az * bx - ax * bz;
  }
  return sum / 2;
}

export function centroid(polygon) {
  let x = 0;
  let z = 0;
  for (const point of polygon) {
    x += point[0];
    z += point[1];
  }
  return [x / polygon.length, z / polygon.length];
}

export function bounds(polygon) {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of polygon) {
    minX = Math.min(minX, x);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxZ = Math.max(maxZ, z);
  }
  return { minX, minZ, maxX, maxZ };
}

/** Lists edges as { a, b, length, dx, dz, nx, nz }, with unit direction and outward normal. */
export function edges(polygon) {
  return polygon.map((a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (b[0] - a[0]) / length;
    const dz = (b[1] - a[1]) / length;
    return { a, b, length, dx, dz, nx: -dz, nz: dx };
  });
}

/** Keeps the part where nx * x + nz * z <= limit. Returns an empty array if nothing is left. */
export function clip(polygon, nx, nz, limit) {
  const result = [];
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const da = nx * a[0] + nz * a[1] - limit;
    const db = nx * b[0] + nz * b[1] - limit;
    if (da <= 0) result.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      result.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return removeShortEdges(result);
}

function removeShortEdges(polygon) {
  const result = polygon.filter((point, i) => {
    const next = polygon[(i + 1) % polygon.length];
    return Math.hypot(next[0] - point[0], next[1] - point[1]) > 0.05;
  });
  return result.length >= 3 ? result : [];
}

export function intersect(polygon, clipper) {
  let result = polygon;
  for (const edge of edges(clipper)) {
    if (result.length === 0) break;
    result = clip(result, edge.nx, edge.nz, edge.nx * edge.a[0] + edge.nz * edge.a[1]);
  }
  return result;
}

/** Moves every edge inwards. Returns an empty array if the polygon collapses. */
export function inset(polygon, distance) {
  let result = polygon;
  for (const edge of edges(polygon)) {
    if (result.length === 0) break;
    result = clip(result, edge.nx, edge.nz, edge.nx * edge.a[0] + edge.nz * edge.a[1] - distance);
  }
  return result;
}

/** Like inset, but always returns the same number of points. For small distances only. */
export function insetVertices(polygon, distance) {
  const list = edges(polygon);
  return polygon.map((point, i) => {
    const before = list[(i + list.length - 1) % list.length];
    const after = list[i];
    const scale = distance / (1 + before.nx * after.nx + before.nz * after.nz);
    return [
      point[0] - (before.nx + after.nx) * scale,
      point[1] - (before.nz + after.nz) * scale,
    ];
  });
}

/** Replaces each corner with an arc. */
export function roundCorners(polygon, radius, segments) {
  const list = edges(polygon);
  const result = [];
  polygon.forEach((corner, i) => {
    const before = list[(i + list.length - 1) % list.length];
    const after = list[i];
    const cosine = before.dx * after.dx + before.dz * after.dz;
    const turn = Math.acos(Math.min(1, Math.max(-1, cosine)));
    // The arc starts this far from the corner; limit it to a share of the shorter edge.
    const reach = Math.min(
      radius * Math.tan(turn / 2),
      Math.min(before.length, after.length) * 0.4,
    );
    const start = [corner[0] - before.dx * reach, corner[1] - before.dz * reach];
    const end = [corner[0] + after.dx * reach, corner[1] + after.dz * reach];
    for (let step = 0; step <= segments; step += 1) {
      const t = step / segments;
      const s = 1 - t;
      result.push([
        s * s * start[0] + 2 * s * t * corner[0] + t * t * end[0],
        s * s * start[1] + 2 * s * t * corner[1] + t * t * end[1],
      ]);
    }
  });
  return result;
}

export function isAxisAlignedRectangle(polygon) {
  return polygon.length === 4 && edges(polygon).every(
    (edge) => Math.abs(edge.dx) < 1e-4 || Math.abs(edge.dz) < 1e-4,
  );
}

/** Shortest side-to-side width, used to reject slivers. */
export function minimumWidth(polygon) {
  let width = Infinity;
  for (const edge of edges(polygon)) {
    const limit = edge.nx * edge.a[0] + edge.nz * edge.a[1];
    let depth = 0;
    for (const [x, z] of polygon) depth = Math.max(depth, limit - (edge.nx * x + edge.nz * z));
    width = Math.min(width, depth);
  }
  return width;
}

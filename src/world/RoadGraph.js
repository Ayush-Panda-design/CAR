import { getBridgeDeckHeight, isInsidePark } from './CityLayout.js';

/**
 * Road network for rendering, traffic and navigation.
 *
 *   node  { id, x, y, z, edges: [edgeId] }                       an intersection or road end
 *   edge  { id, a, b, road, length, direction, setbackA, setbackB, lanes: [laneId] }
 *   lane  { id, edge, from, to, index, speedLimit, start, end, length, next }
 *
 * Setbacks are the distances from each node to the edge of its intersection. Lanes run
 * between them on the right-hand side of the road; index 0 is nearest the centre line.
 * lane.next lists { lane, turn } for each lane that can be entered at the lane's end, where
 * turn is 'straight', 'left', 'right' or 'uturn'.
 */
export class RoadGraph {
  constructor(layout, config) {
    this.roads = config.roads;
    this.nodes = [];
    this.edges = [];
    this.lanes = [];
    this.nodeIndex = new Map();

    this.addGrid(layout);
    this.addBridge(layout);
    this.computeSetbacks();
    this.createLanes(layout);
    this.connectLanes();
  }

  addGrid(layout) {
    const { avenues, streets, diagonal, park } = layout;
    const lastRow = streets.length - 1;

    for (let column = 0; column < avenues.length; column += 1) {
      for (let row = 0; row < lastRow; row += 1) {
        const crossesPark = isInsidePark(park, column - 1, row) && isInsidePark(park, column, row);
        if (!crossesPark) this.addEdge(avenues[column], streets[row], avenues[column], streets[row + 1], 'avenue');
      }
    }

    const diagonalX = (row) => diagonal.origin[0] + (row - diagonal.startStreet) * diagonal.stepX;
    for (let row = 0; row <= lastRow; row += 1) {
      const stops = [...avenues];
      if (row >= diagonal.startStreet && !stops.includes(diagonalX(row))) stops.push(diagonalX(row));
      stops.sort((a, b) => a - b);
      for (let i = 0; i < stops.length - 1; i += 1) {
        const middle = (stops[i] + stops[i + 1]) / 2;
        const column = avenues.findLastIndex((x) => x < middle);
        const crossesPark = isInsidePark(park, column, row - 1) && isInsidePark(park, column, row);
        if (!crossesPark) this.addEdge(stops[i], streets[row], stops[i + 1], streets[row], 'street');
      }
      if (row > diagonal.startStreet) {
        this.addEdge(diagonalX(row - 1), streets[row - 1], diagonalX(row), streets[row], 'diagonal');
      }
    }
  }

  addBridge(layout) {
    const { bridge, avenues } = layout;
    this.addEdge(avenues.at(-1), bridge.z, bridge.endX + 30, bridge.z, 'bridge');
  }

  getNode(x, z) {
    const key = `${Math.round(x * 10)},${Math.round(z * 10)}`;
    let node = this.nodeIndex.get(key);
    if (!node) {
      node = { id: this.nodes.length, x, y: 0, z, edges: [] };
      this.nodes.push(node);
      this.nodeIndex.set(key, node);
    }
    return node;
  }

  addEdge(ax, az, bx, bz, road) {
    const a = this.getNode(ax, az);
    const b = this.getNode(bx, bz);
    const length = Math.hypot(bx - ax, bz - az);
    const edge = {
      id: this.edges.length,
      a: a.id,
      b: b.id,
      road,
      length,
      direction: [(bx - ax) / length, (bz - az) / length],
      setbackA: 0,
      setbackB: 0,
      lanes: [],
    };
    this.edges.push(edge);
    a.edges.push(edge.id);
    b.edges.push(edge.id);
  }

  /**
   * The closest point on any lane, facing the way the lane runs: { x, z, heading }. A lane
   * going the way the car already faces wins over an equally close one going the other way.
   */
  nearestLanePoint(x, z, heading) {
    const facingX = -Math.sin(heading);
    const facingZ = -Math.cos(heading);
    let best = null;
    for (const { start, end } of this.lanes) {
      const dx = end.x - start.x;
      const dz = end.z - start.z;
      const length = Math.hypot(dx, dz);
      // Kept a car's length clear of the intersections at both ends.
      const margin = Math.min(6, length / 2);
      const along = ((x - start.x) * dx + (z - start.z) * dz) / length;
      const t = Math.min(length - margin, Math.max(margin, along)) / length;
      const px = start.x + dx * t;
      const pz = start.z + dz * t;
      const turnedAway = (dx * facingX + dz * facingZ) / length < 0;
      const score = Math.hypot(x - px, z - pz) + (turnedAway ? 10 : 0);
      if (!best || score < best.score) best = { score, x: px, z: pz, heading: Math.atan2(-dx, -dz) };
    }
    return { x: best.x, z: best.z, heading: best.heading };
  }

  /** Unit direction of an edge as it leaves the given node. */
  directionFrom(edge, nodeId) {
    const sign = edge.a === nodeId ? 1 : -1;
    return [edge.direction[0] * sign, edge.direction[1] * sign];
  }

  /** An edge must stop where the crossing roads' curbs meet its own. */
  computeSetbacks() {
    for (const node of this.nodes) {
      for (const id of node.edges) {
        const edge = this.edges[id];
        const own = this.directionFrom(edge, node.id);
        const ownHalf = this.roads[edge.road].carriageway / 2;
        let setback = 0;
        for (const otherId of node.edges) {
          if (otherId === id) continue;
          const other = this.edges[otherId];
          const direction = this.directionFrom(other, node.id);
          const cosine = own[0] * direction[0] + own[1] * direction[1];
          const sine = Math.abs(own[0] * direction[1] - own[1] * direction[0]);
          if (sine < 0.01) continue;
          const otherHalf = this.roads[other.road].carriageway / 2;
          setback = Math.max(setback, (otherHalf + ownHalf * Math.abs(cosine)) / sine);
        }
        if (edge.a === node.id) edge.setbackA = setback;
        else edge.setbackB = setback;
      }
    }
  }

  createLanes(layout) {
    const heightAt = (edge, x) => (edge.road === 'bridge' ? getBridgeDeckHeight(layout.bridge, x) : 0);
    for (const edge of this.edges) {
      const { lanesPerDirection, laneWidth, speedLimit } = this.roads[edge.road];
      const nodeA = this.nodes[edge.a];
      const [dx, dz] = edge.direction;
      for (const forward of [true, false]) {
        const sign = forward ? 1 : -1;
        for (let index = 0; index < lanesPerDirection; index += 1) {
          // Right of the direction of travel is (-dz, dx).
          const offset = sign * (index + 0.5) * laneWidth;
          const pointAt = (distance) => {
            const x = nodeA.x + dx * distance - dz * offset;
            return { x, y: heightAt(edge, x), z: nodeA.z + dz * distance + dx * offset };
          };
          const nearA = pointAt(edge.setbackA);
          const nearB = pointAt(edge.length - edge.setbackB);
          const lane = {
            id: this.lanes.length,
            edge: edge.id,
            from: forward ? edge.a : edge.b,
            to: forward ? edge.b : edge.a,
            index,
            speedLimit,
            start: forward ? nearA : nearB,
            end: forward ? nearB : nearA,
            length: edge.length - edge.setbackA - edge.setbackB,
            next: [],
          };
          this.lanes.push(lane);
          edge.lanes.push(lane.id);
        }
      }
    }
  }

  connectLanes() {
    for (const lane of this.lanes) {
      const incoming = this.directionFrom(this.edges[lane.edge], lane.from);
      const node = this.nodes[lane.to];
      const isDeadEnd = node.edges.length === 1;
      const lanesHere = this.roads[this.edges[lane.edge].road].lanesPerDirection;
      const allTurns = [];

      for (const id of node.edges) {
        const isUturn = id === lane.edge;
        if (isUturn && !isDeadEnd) continue;
        const edge = this.edges[id];
        const outgoing = this.directionFrom(edge, node.id);
        const cosine = incoming[0] * outgoing[0] + incoming[1] * outgoing[1];
        const cross = incoming[0] * outgoing[1] - incoming[1] * outgoing[0];
        const turn = isUturn ? 'uturn' : getTurn(cosine, cross);

        const options = edge.lanes.map((laneId) => this.lanes[laneId]).filter((next) => next.from === node.id);
        const wanted = turn === 'right' ? options.length - 1 : Math.min(lane.index, options.length - 1);
        allTurns.push({ lane: options[wanted].id, turn });
      }

      // Left turns leave from the inner lane and right turns from the outer lane, unless
      // that would leave this lane with nowhere to go, as at some T-junctions.
      const allowed = allTurns.filter(({ turn }) => (
        (turn !== 'left' || lane.index === 0) && (turn !== 'right' || lane.index === lanesHere - 1)
      ));
      lane.next = allowed.length > 0 ? allowed : allTurns;
    }
  }
}

function getTurn(cosine, cross) {
  if (cosine > 0.8) return 'straight';
  return cross > 0 ? 'right' : 'left';
}

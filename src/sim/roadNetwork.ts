import type { BakedRoad, RoadCorridor } from '@/sim/mapLoader';

export interface WallSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  y: number;
}

export interface TurnFillet {
  x: number;
  z: number;
  radius: number;
}

export interface BoundaryLock {
  x: number;
  y: number;
  z: number;
  angle: number;
}

export interface CleanRoadResult {
  roads: BakedRoad[];
  corridors: RoadCorridor[];
  walls: WallSegment[];
  turnFillets: TurnFillet[];
  intersections: Array<{ x: number; z: number; y: number }>;
  boundaryLocks: BoundaryLock[];
}

function polylineLength(pts: [number, number][]): number {
  let sum = 0;
  for (let i = 1; i < pts.length; i++) {
    sum += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  return sum;
}

export function sanitizeRoadNetwork(rawRoads: BakedRoad[]): CleanRoadResult {
  const elevatedAnchors: Array<{ x: number; z: number; y: number }> = [];
  for (const r of rawRoads) {
    if (r.elevation > 2 && !r.type.endsWith('_link') && r.points.length >= 2) {
      for (const [x, z] of r.points) {
        elevatedAnchors.push({ x, z, y: r.elevation });
      }
    }
  }

  const distToDeck = (x: number, z: number) => {
    let bestD = Infinity;
    let bestY = 11.5;
    for (const a of elevatedAnchors) {
      const d = Math.hypot(x - a.x, z - a.z);
      if (d < bestD) {
        bestD = d;
        bestY = a.y;
      }
    }
    return { dist: bestD, y: bestY };
  };

  // 1. Keep only real long Gardiner ramps; deduplicate parallel ways aggressively
  const seenCorridorKeys = new Set<string>();
  const roads: BakedRoad[] = [];

  for (const r of rawRoads) {
    if (!r.points || r.points.length < 2) continue;
    if (['service', 'footway', 'cycleway', 'path', 'steps'].includes(r.type)) continue;

    const isLink = r.type.endsWith('_link');
    const len = polylineLength(r.points);
    if (isLink) {
      const start = r.points[0];
      const end = r.points[r.points.length - 1];
      const dStart = distToDeck(start[0], start[1]).dist;
      const dEnd = distToDeck(end[0], end[1]).dist;
      if (len < 68 || Math.min(dStart, dEnd) > 55) continue;
    }

    const mid = r.points[Math.floor(r.points.length / 2)];
    const bucket = r.elevation > 2 ? 56 : 20;
    const key = `${r.elevation > 2 ? 'E' : 'G'}:${isLink ? 'L' : 'M'}:${Math.round(mid[0] / bucket)}:${Math.round(mid[1] / bucket)}:${r.oneway ? 1 : 0}`;
    if (seenCorridorKeys.has(key)) continue;
    seenCorridorKeys.add(key);

    roads.push(r);
  }

  // 2. Build corridors with smooth ramp slopes tied directly to the nearest Gardiner deck height
  const corridors: RoadCorridor[] = [];

  for (const r of roads) {
    const isRamp = r.type.endsWith('_link');
    const isElevated = r.elevation > 2 && !isRamp;
    const halfW = isElevated ? 10.5 : isRamp ? 5.8 : Math.max(4.5, (r.width || 10) * 0.54);
    const pts = r.points;

    const d0 = distToDeck(pts[0][0], pts[0][1]);
    const d1 = distToDeck(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    const startElev = isRamp ? (d0.dist <= d1.dist ? d0.y : 0.6) : r.elevation;
    const endElev = isRamp ? (d1.dist < d0.dist ? d1.y : 0.6) : r.elevation;

    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      if (Math.hypot(bx - ax, bz - az) < 1) continue;

      const t0 = i / (pts.length - 1);
      const t1 = (i + 1) / (pts.length - 1);
      const yStart = isRamp ? startElev + (endElev - startElev) * t0 : r.elevation;
      const yEnd = isRamp ? startElev + (endElev - startElev) * t1 : r.elevation;

      corridors.push({
        ax,
        az,
        bx,
        bz,
        yStart,
        yEnd,
        halfW,
        name: isElevated ? 'Gardiner Expressway' : isRamp ? 'Gardiner Ramp' : r.name || 'Downtown Toronto',
        isElevated,
        isRamp,
      });
    }
  }

  // 3. Spaced Gardiner walls (skipping ramp merge zones)
  const walls: WallSegment[] = [];
  for (let i = 0; i < corridors.length && walls.length < 320; i++) {
    const c = corridors[i];
    if (!c.isElevated || i % 8 !== 0) continue;
    const dx = c.bx - c.ax;
    const dz = c.bz - c.az;
    const len = Math.hypot(dx, dz);
    if (len < 8) continue;
    const ux = dx / len;
    const uz = dz / len;
    const px = -uz;
    const pz = ux;
    const halfLen = Math.min(12, len * 1.2);
    const wy = (c.yStart + c.yEnd) * 0.5;

    for (const side of [-1, 1]) {
      const wx = (c.ax + c.bx) * 0.5 + px * side * (c.halfW - 0.35);
      const wz = (c.az + c.bz) * 0.5 + pz * side * (c.halfW - 0.35);
      const nearRamp = corridors.some(
        (other) => other.isRamp && Math.hypot(wx - other.ax, wz - other.az) < 28
      );
      if (!nearRamp) {
        walls.push({ ax: wx - ux * halfLen, az: wz - uz * halfLen, bx: wx + ux * halfLen, bz: wz + uz * halfLen, y: wy });
      }
    }
  }

  // 4. Turn fillets + corner-clustered intersection signals
  const turnFillets: TurnFillet[] = [];
  const intersections: Array<{ x: number; z: number; y: number }> = [];
  const ground = corridors.filter((c) => !c.isElevated && !c.isRamp);
  for (let i = 0; i < ground.length; i += 5) {
    const a = ground[i];
    for (let j = i + 8; j < Math.min(ground.length, i + 36); j += 5) {
      const b = ground[j];
      if (Math.hypot(a.bx - b.ax, a.bz - b.az) < 9) {
        const ix = (a.bx + b.ax) * 0.5;
        const iz = (a.bz + b.az) * 0.5;
        if (turnFillets.length < 280) turnFillets.push({ x: ix, z: iz, radius: 11.5 });
        if (intersections.length < 75 && !intersections.some((n) => Math.hypot(n.x - ix, n.z - iz) < 48)) {
          intersections.push({ x: ix, z: iz, y: a.yStart });
        }
        break;
      }
    }
  }

  // 5. Boundary locks only at far outer endpoints (at least 240m from origin, max 24)
  const boundaryLocks: BoundaryLock[] = [];
  for (const r of roads) {
    if (r.type.endsWith('_link')) continue;
    const pts = r.points;
    const endpoints: Array<{ pt: [number, number]; dirFrom: [number, number] }> = [
      { pt: pts[0], dirFrom: pts[1] },
      { pt: pts[pts.length - 1], dirFrom: pts[pts.length - 2] },
    ];
    for (const ep of endpoints) {
      if (Math.hypot(ep.pt[0], ep.pt[1]) < 240) continue;
      const connected = roads.some((other) => {
        if (other === r) return false;
        return other.points.some(([ox, oz]) => Math.hypot(ox - ep.pt[0], oz - ep.pt[1]) < 26);
      });
      if (!connected && boundaryLocks.length < 24 && !boundaryLocks.some((l) => Math.hypot(l.x - ep.pt[0], l.z - ep.pt[1]) < 75)) {
        const angle = Math.atan2(ep.dirFrom[0] - ep.pt[0], ep.dirFrom[1] - ep.pt[1]);
        boundaryLocks.push({ x: ep.pt[0], y: r.elevation, z: ep.pt[1], angle });
      }
    }
  }

  return { roads, corridors, walls, turnFillets, intersections, boundaryLocks };
}

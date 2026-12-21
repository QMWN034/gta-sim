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

export interface CleanRoadResult {
  roads: BakedRoad[];
  corridors: RoadCorridor[];
  walls: WallSegment[];
  turnFillets: TurnFillet[];
  intersections: Array<{ x: number; z: number; y: number }>;
}

function polylineLength(pts: [number, number][]): number {
  let sum = 0;
  for (let i = 1; i < pts.length; i++) {
    sum += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  return sum;
}

export function sanitizeRoadNetwork(rawRoads: BakedRoad[]): CleanRoadResult {
  const elevatedAnchors: [number, number][] = [];
  for (const r of rawRoads) {
    if (r.elevation > 2 && r.points.length >= 2) {
      elevatedAnchors.push(r.points[0], r.points[r.points.length - 1]);
    }
  }

  // 1. Prune ghost ramps: keep only real long ramps that actually bridge ground -> deck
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
      const nearStart = elevatedAnchors.some(([ex, ez]) => Math.hypot(start[0] - ex, start[1] - ez) < 40);
      const nearEnd = elevatedAnchors.some(([ex, ez]) => Math.hypot(end[0] - ex, end[1] - ez) < 40);
      if (len < 75 || (nearStart && nearEnd) || (!nearStart && !nearEnd)) continue;
    }

    const mid = r.points[Math.floor(r.points.length / 2)];
    const bucket = r.elevation > 2 ? 36 : 16;
    const key = `${r.elevation > 2 ? 'E' : 'G'}:${isLink ? 'L' : 'M'}:${Math.round(mid[0] / bucket)}:${Math.round(mid[1] / bucket)}:${r.oneway ? 1 : 0}`;
    if (seenCorridorKeys.has(key)) continue;
    seenCorridorKeys.add(key);

    roads.push(r);
  }

  // 2. Build corridors with matching ramp elevations + collect intersection nodes
  const corridors: RoadCorridor[] = [];
  const elevatedDeckPts: Array<{ x: number; z: number; y: number }> = [];

  for (const r of roads) {
    if (r.elevation > 2 && !r.type.endsWith('_link')) {
      for (let i = 0; i < r.points.length; i++) {
        elevatedDeckPts.push({ x: r.points[i][0], z: r.points[i][1], y: r.elevation });
      }
    }
  }

  const deckYAt = (x: number, z: number) => {
    let bestY = 11.5;
    let bestD = Infinity;
    for (const p of elevatedDeckPts) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < bestD) {
        bestD = d;
        bestY = p.y;
      }
    }
    return bestD < 160 ? bestY : 11.5;
  };

  for (const r of roads) {
    const isRamp = r.type.endsWith('_link');
    const isElevated = r.elevation > 2 && !isRamp;
    const halfW = isElevated ? 10.5 : isRamp ? 5.8 : Math.max(4.8, (r.width || 10) * 0.56);
    const pts = r.points;
    const endPt = pts[pts.length - 1];
    const startPt = pts[0];
    const startElev = elevatedAnchors.some(([ex, ez]) => Math.hypot(startPt[0] - ex, startPt[1] - ez) < 40)
      ? deckYAt(startPt[0], startPt[1])
      : 0.6;
    const endElev = elevatedAnchors.some(([ex, ez]) => Math.hypot(endPt[0] - ex, endPt[1] - ez) < 40)
      ? deckYAt(endPt[0], endPt[1])
      : 0.6;

    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const segLen = Math.hypot(bx - ax, bz - az);
      if (segLen < 1) continue;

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

  // 3. Spaced Gardiner walls (only outside ramps & merges)
  const walls: WallSegment[] = [];
  for (let i = 0; i < corridors.length && walls.length < 320; i++) {
    const c = corridors[i];
    if (!c.isElevated || i % 9 !== 0) continue;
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
        (other) => other.isRamp && Math.hypot(wx - other.ax, wz - other.az) < 26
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
        if (intersections.length < 90 && !intersections.some((n) => Math.hypot(n.x - ix, n.z - iz) < 42)) {
          intersections.push({ x: ix, z: iz, y: a.yStart });
        }
        break;
      }
    }
  }

  return { roads, corridors, walls, turnFillets, intersections };
}

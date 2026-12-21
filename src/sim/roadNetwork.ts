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

  const isNearElevated = (pts: [number, number][]) =>
    [pts[0], pts[pts.length - 1]].some(([x, z]) =>
      elevatedAnchors.some(([ex, ez]) => Math.hypot(x - ex, z - ez) < 65)
    );

  // 1. Prune ghost ramps & duplicate parallel Gardiner stubs
  const seenCorridorKeys = new Set<string>();
  const roads: BakedRoad[] = [];

  for (const r of rawRoads) {
    if (!r.points || r.points.length < 2) continue;
    if (['service', 'footway', 'cycleway', 'path', 'steps'].includes(r.type)) continue;

    const isLink = r.type.endsWith('_link');
    const len = polylineLength(r.points);
    if (isLink && (len < 45 || !isNearElevated(r.points))) continue;

    const mid = r.points[Math.floor(r.points.length / 2)];
    const bucket = r.elevation > 2 ? 32 : 16;
    const key = `${r.elevation > 2 ? 'E' : 'G'}:${isLink ? 'L' : 'M'}:${Math.round(mid[0] / bucket)}:${Math.round(mid[1] / bucket)}:${r.oneway ? 1 : 0}`;
    if (!isLink && seenCorridorKeys.has(key)) continue;
    seenCorridorKeys.add(key);

    roads.push(r);
  }

  // 2. Build corridors + bridge gaps along elevated Gardiner deck
  const corridors: RoadCorridor[] = [];
  const elevatedPts: Array<{ x: number; z: number; y: number }> = [];

  for (const r of roads) {
    const isRamp = r.type.endsWith('_link');
    const isElevated = r.elevation > 2 && !isRamp;
    const halfW = isElevated ? 10.5 : isRamp ? 5.6 : Math.max(4.8, (r.width || 10) * 0.56);
    const pts = r.points;

    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const segLen = Math.hypot(bx - ax, bz - az);
      if (segLen < 1) continue;

      const yStart = isRamp ? Math.max(0.6, (i / (pts.length - 1)) * 11.5) : r.elevation;
      const yEnd = isRamp ? Math.max(0.6, ((i + 1) / (pts.length - 1)) * 11.5) : r.elevation;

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

      if (isElevated && i % 4 === 0) {
        elevatedPts.push({ x: (ax + bx) * 0.5, z: (az + bz) * 0.5, y: (yStart + yEnd) * 0.5 });
      }
    }
  }

  // Connect nearby elevated segments across small OSM splits/gaps
  for (let i = 0; i < elevatedPts.length; i++) {
    const a = elevatedPts[i];
    for (let j = i + 1; j < elevatedPts.length; j++) {
      const b = elevatedPts[j];
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d > 24 && d < 95 && Math.abs(b.y - a.y) < 2.5) {
        corridors.push({
          ax: a.x,
          az: a.z,
          bx: b.x,
          bz: b.z,
          yStart: a.y,
          yEnd: b.y,
          halfW: 10.5,
          name: 'Gardiner Expressway',
          isElevated: true,
          isRamp: false,
        });
        break;
      }
    }
  }

  // 3. Spaced, non-overlapping Gardiner walls (capped to avoid 12k wall spam)
  const walls: WallSegment[] = [];
  for (let i = 0; i < corridors.length && walls.length < 480; i++) {
    const c = corridors[i];
    if (!c.isElevated || i % 7 !== 0) continue;

    const dx = c.bx - c.ax;
    const dz = c.bz - c.az;
    const len = Math.hypot(dx, dz);
    if (len < 6) continue;

    const ux = dx / len;
    const uz = dz / len;
    const px = -uz;
    const pz = ux;
    const halfLen = Math.min(13, len * 1.4);
    const wy = (c.yStart + c.yEnd) * 0.5;

    for (const side of [-1, 1]) {
      const wx = (c.ax + c.bx) * 0.5 + px * side * (c.halfW - 0.35);
      const wz = (c.az + c.bz) * 0.5 + pz * side * (c.halfW - 0.35);

      const crossesDeck = corridors.some((other) => {
        if (other === c || other.isRamp || Math.abs(other.yStart - wy) > 3.5) return false;
        const vx = other.bx - other.ax;
        const vz = other.bz - other.az;
        const l2 = vx * vx + vz * vz || 1;
        const u = Math.max(0, Math.min(1, ((wx - other.ax) * vx + (wz - other.az) * vz) / l2));
        const d = Math.hypot(wx - (other.ax + vx * u), wz - (other.az + vz * u));
        return d < other.halfW * 0.75;
      });

      if (!crossesDeck) {
        walls.push({
          ax: wx - ux * halfLen,
          az: wz - uz * halfLen,
          bx: wx + ux * halfLen,
          bz: wz + uz * halfLen,
          y: wy,
        });
      }
    }
  }

  // 4. Curved right-turn fillet zones on ground streets
  const turnFillets: TurnFillet[] = [];
  const ground = corridors.filter((c) => !c.isElevated && !c.isRamp);
  for (let i = 0; i < ground.length && turnFillets.length < 320; i += 4) {
    const a = ground[i];
    for (let j = i + 8; j < Math.min(ground.length, i + 40); j += 4) {
      const b = ground[j];
      if (Math.hypot(a.bx - b.ax, a.bz - b.az) < 9) {
        turnFillets.push({ x: (a.bx + b.ax) * 0.5, z: (a.bz + b.az) * 0.5, radius: 11.5 });
        break;
      }
    }
  }

  return { roads, corridors, walls, turnFillets };
}

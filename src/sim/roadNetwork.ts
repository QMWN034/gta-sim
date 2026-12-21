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
  const seenKeys = new Set<string>();
  const roads: BakedRoad[] = [];

  for (const r of rawRoads) {
    if (!r.points || r.points.length < 2) continue;
    if (['service', 'footway', 'cycleway', 'path', 'steps'].includes(r.type)) continue;

    const isLink = r.type.endsWith('_link');
    // Strip disconnected/overlapping OSM link ramps until we wire true endpoint-snapped ramps
    if (isLink) continue;

    const len = polylineLength(r.points);
    if (len < 18) continue;

    const isElevated = r.elevation > 2;
    const mid = r.points[Math.floor(r.points.length / 2)];
    const bucket = isElevated ? 64 : 24;
    const key = `${isElevated ? 'E' : 'G'}:${Math.round(mid[0] / bucket)}:${Math.round(mid[1] / bucket)}:${r.oneway ? 1 : 0}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    // Clamp Gardiner height to a realistic uniform ~7.5m instead of runaway baked heights
    const normalizedElev = isElevated ? Math.min(8.2, Math.max(6.8, r.elevation)) : 0.6;
    roads.push({ ...r, elevation: normalizedElev });
  }

  const corridors: RoadCorridor[] = [];
  for (const r of roads) {
    const isElevated = r.elevation > 2;
    const halfW = isElevated ? 10.5 : Math.max(4.8, (r.width || 10) * 0.55);
    const pts = r.points;

    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      if (Math.hypot(bx - ax, bz - az) < 1) continue;

      corridors.push({
        ax,
        az,
        bx,
        bz,
        yStart: r.elevation,
        yEnd: r.elevation,
        halfW,
        name: isElevated ? 'Gardiner Expressway' : r.name || 'Downtown Toronto',
        isElevated,
        isRamp: false,
      });
    }
  }

  const walls: WallSegment[] = [];
  for (let i = 0; i < corridors.length && walls.length < 240; i++) {
    const c = corridors[i];
    if (!c.isElevated || i % 6 !== 0) continue;
    const dx = c.bx - c.ax;
    const dz = c.bz - c.az;
    const len = Math.hypot(dx, dz);
    if (len < 8) continue;
    const ux = dx / len;
    const uz = dz / len;
    const px = -uz;
    const pz = ux;
    const halfLen = Math.min(14, len * 1.25);

    for (const side of [-1, 1]) {
      const wx = (c.ax + c.bx) * 0.5 + px * side * (c.halfW - 0.35);
      const wz = (c.az + c.bz) * 0.5 + pz * side * (c.halfW - 0.35);
      walls.push({ ax: wx - ux * halfLen, az: wz - uz * halfLen, bx: wx + ux * halfLen, bz: wz + uz * halfLen, y: c.yStart });
    }
  }

  const turnFillets: TurnFillet[] = [];
  const intersections: Array<{ x: number; z: number; y: number }> = [];
  const ground = corridors.filter((c) => !c.isElevated);
  for (let i = 0; i < ground.length; i += 5) {
    const a = ground[i];
    for (let j = i + 8; j < Math.min(ground.length, i + 36); j += 5) {
      const b = ground[j];
      if (Math.hypot(a.bx - b.ax, a.bz - b.az) < 9) {
        const ix = (a.bx + b.ax) * 0.5;
        const iz = (a.bz + b.az) * 0.5;
        if (turnFillets.length < 240) turnFillets.push({ x: ix, z: iz, radius: 11.5 });
        if (intersections.length < 75 && !intersections.some((n) => Math.hypot(n.x - ix, n.z - iz) < 48)) {
          intersections.push({ x: ix, z: iz, y: 0.6 });
        }
        break;
      }
    }
  }

  const boundaryLocks: BoundaryLock[] = [];
  for (const r of roads) {
    if (r.elevation > 2) continue;
    const pts = r.points;
    const endpoints: Array<{ pt: [number, number]; dirFrom: [number, number] }> = [
      { pt: pts[0], dirFrom: pts[1] },
      { pt: pts[pts.length - 1], dirFrom: pts[pts.length - 2] },
    ];
    for (const ep of endpoints) {
      if (Math.hypot(ep.pt[0], ep.pt[1]) < 260) continue;
      const connected = roads.some((other) => {
        if (other === r) return false;
        return other.points.some(([ox, oz]) => Math.hypot(ox - ep.pt[0], oz - ep.pt[1]) < 28);
      });
      if (!connected && boundaryLocks.length < 18 && !boundaryLocks.some((l) => Math.hypot(l.x - ep.pt[0], l.z - ep.pt[1]) < 90)) {
        const angle = Math.atan2(ep.dirFrom[0] - ep.pt[0], ep.dirFrom[1] - ep.pt[1]);
        boundaryLocks.push({ x: ep.pt[0], y: 0.6, z: ep.pt[1], angle });
      }
    }
  }

  return { roads, corridors, walls, turnFillets, intersections, boundaryLocks };
}
